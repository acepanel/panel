package service

import (
	"bufio"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"os/exec"
	"time"

	"github.com/coder/websocket"
	"github.com/leonelquinteros/gotext"
	stdssh "golang.org/x/crypto/ssh"

	"github.com/acepanel/panel/v3/internal/biz"
	"github.com/acepanel/panel/v3/internal/request"
	"github.com/acepanel/panel/v3/pkg/config"
	"github.com/acepanel/panel/v3/pkg/docker"
	"github.com/acepanel/panel/v3/pkg/shell"
	"github.com/acepanel/panel/v3/pkg/ssh"
	"github.com/acepanel/panel/v3/pkg/tools"
)

type WsService struct {
	t                  *gotext.Locale
	conf               *config.Config
	log                *slog.Logger
	sshRepo            *biz.SSHUsecase
	settingRepo        *biz.SettingUsecase
	certRepo           *biz.CertUsecase
	backupRepo         *biz.BackupUsecase
	taskRepo           *biz.TaskUsecase
	containerRepo      *biz.ContainerUsecase
	containerImageRepo *biz.ContainerImageUsecase
}

func NewWsService(
	backupUsecase *biz.BackupUsecase,
	certUsecase *biz.CertUsecase,
	containerImageUsecase *biz.ContainerImageUsecase,
	containerUsecase *biz.ContainerUsecase,
	sshUsecase *biz.SSHUsecase,
	settingUsecase *biz.SettingUsecase,
	taskUsecase *biz.TaskUsecase,
	conf *config.Config,
	t *gotext.Locale,
	log *slog.Logger,
) *WsService {
	return &WsService{
		t:                  t,
		conf:               conf,
		log:                log,
		sshRepo:            sshUsecase,
		settingRepo:        settingUsecase,
		certRepo:           certUsecase,
		backupRepo:         backupUsecase,
		taskRepo:           taskUsecase,
		containerRepo:      containerUsecase,
		containerImageRepo: containerImageUsecase,
	}
}

func (s *WsService) Exec(w http.ResponseWriter, r *http.Request) {
	ws, err := upgradeWS(w, r, s.conf)
	if err != nil {
		s.log.Warn(s.t.Get("upgrade exec ws error"), slog.Any("err", err))
		return
	}
	defer func(ws *websocket.Conn) { _ = ws.CloseNow() }(ws)

	ctx, cancel := context.WithCancel(r.Context())
	defer cancel()

	_, cmd, err := ws.Read(ctx)
	if err != nil {
		_ = ws.Close(websocket.StatusNormalClosure, s.t.Get("failed to read command: %v", err))
		return
	}

	out, err := shell.ExecWithPipe(ctx, string(cmd))
	if err != nil {
		_ = ws.Close(websocket.StatusNormalClosure, s.t.Get("failed to run command: %v", err))
		return
	}
	// 关闭读端，避免子孙进程持有写端时拷贝协程阻塞
	defer func() { _ = out.Close() }()
	s.log.Info(s.t.Get("exec session opened"), slog.String("type", biz.OperationTypePanel), slog.Uint64("operator_id", biz.OperatorID(r.Context())))

	go func() {
		scanner := bufio.NewScanner(out)
		for scanner.Scan() {
			if werr := ws.Write(ctx, websocket.MessageText, []byte(scanner.Text())); werr != nil {
				return
			}
		}
		// 输出结束后主动关闭连接以结束 readLoop
		if serr := scanner.Err(); serr != nil {
			_ = ws.Close(websocket.StatusNormalClosure, s.t.Get("failed to read command output: %v", serr))
			return
		}
		_ = ws.Close(websocket.StatusNormalClosure, "")
	}()

	s.keepalive(ctx, ws, cancel)
	s.readLoop(ctx, ws)
}

// Follow 实时跟踪文件、systemd 服务或容器日志
func (s *WsService) Follow(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.FileFollow](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}
	if req.Path == "" && req.Service == "" && req.Container == "" {
		Error(w, http.StatusUnprocessableEntity, s.t.Get("path, service or container is required"))
		return
	}

	ws, err := upgradeWS(w, r, s.conf)
	if err != nil {
		s.log.Warn(s.t.Get("upgrade follow ws error"), slog.Any("err", err))
		return
	}
	defer func(ws *websocket.Conn) { _ = ws.CloseNow() }(ws)

	ctx, cancel := context.WithCancel(r.Context())
	defer cancel()

	if req.Container != "" {
		s.followContainer(ctx, ws, req.Container)
		return
	}

	var cmd *exec.Cmd
	switch {
	case req.Service != "":
		cmd = shell.Command(ctx, "journalctl", "--no-pager", "--all", "-n", "0", "-f", "-u", req.Service)
	case req.Offset > 0:
		// 从首屏末尾续读，tail -c 的偏移从 1 开始
		cmd = shell.Command(ctx, "tail", "-c", fmt.Sprintf("+%d", req.Offset+1), "-F", req.Path)
	default:
		cmd = shell.Command(ctx, "tail", "-n", "0", "-F", req.Path)
	}
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		_ = ws.Close(websocket.StatusNormalClosure, err.Error())
		return
	}
	if err := cmd.Start(); err != nil {
		_ = ws.Close(websocket.StatusNormalClosure, err.Error())
		return
	}

	done := make(chan struct{})
	go func() {
		defer close(done)
		defer cancel() // 输出结束时退出下方读取循环
		buf := make([]byte, 4096)
		for {
			n, rerr := stdout.Read(buf)
			if n > 0 {
				if werr := ws.Write(ctx, websocket.MessageBinary, buf[:n]); werr != nil {
					return
				}
			}
			if rerr != nil {
				return
			}
		}
	}()

	// 取消后等输出读完再 Wait，避免僵尸进程
	defer func() {
		cancel()
		<-done
		_ = cmd.Wait()
	}()

	s.keepalive(ctx, ws, cancel)
	for {
		_, _, rerr := ws.Read(ctx)
		if rerr != nil {
			return
		}
	}
}

// PTY 以首条消息为命令，在 PTY 中执行并实时返回输出
func (s *WsService) PTY(w http.ResponseWriter, r *http.Request) {
	ws, err := upgradeWS(w, r, s.conf)
	if err != nil {
		s.log.Warn(s.t.Get("upgrade pty ws error"), slog.Any("err", err))
		return
	}
	defer func(ws *websocket.Conn) { _ = ws.CloseNow() }(ws)

	ctx, cancel := context.WithCancel(r.Context())
	defer cancel()

	_, message, err := ws.Read(ctx)
	if err != nil {
		_ = ws.Close(websocket.StatusNormalClosure, s.t.Get("failed to read command: %v", err))
		return
	}
	command := string(message)
	if command == "" {
		_ = ws.Close(websocket.StatusNormalClosure, s.t.Get("command is empty"))
		return
	}

	turn, err := shell.NewPTYTurn(ctx, ws, command)
	if err != nil {
		_ = ws.Write(ctx, websocket.MessageBinary, []byte("\r\n"+s.t.Get("Failed to start command: %v", err)+"\r\n"))
		_ = ws.Close(websocket.StatusNormalClosure, "")
		return
	}
	s.log.Info(s.t.Get("terminal session opened"), slog.String("type", biz.OperationTypePanel), slog.Uint64("operator_id", biz.OperatorID(r.Context())))

	go func() {
		defer turn.Close()
		_ = turn.Handle(ctx)
	}()

	s.keepalive(ctx, ws, cancel)
	turn.Wait()
}

func (s *WsService) Session(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.ID](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}
	info, err := s.sshRepo.Get(req.ID)
	if err != nil {
		Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	ws, err := upgradeWS(w, r, s.conf)
	if err != nil {
		s.log.Warn(s.t.Get("upgrade session ws error"), slog.Any("err", err))
		return
	}
	defer func(ws *websocket.Conn) { _ = ws.CloseNow() }(ws)

	sshClient, err := ssh.NewSSHClient(info.Config)
	if err != nil {
		_ = ws.Close(websocket.StatusNormalClosure, err.Error())
		return
	}
	defer func(sshClient *stdssh.Client) { _ = sshClient.Close() }(sshClient)

	ctx, cancel := context.WithCancel(r.Context())
	defer cancel()

	turn, err := ssh.NewTurn(ctx, ws, sshClient)
	if err != nil {
		_ = ws.Close(websocket.StatusNormalClosure, err.Error())
		return
	}
	s.log.Info(s.t.Get("ssh session opened"), slog.String("type", biz.OperationTypeSSH), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.Uint64("id", uint64(info.ID)), slog.String("name", info.Name), slog.String("host", info.Host), slog.Uint64("port", uint64(info.Port)))

	go func() {
		defer turn.Close() // 关闭连接以结束 Wait
		_ = turn.Handle(ctx)
	}()

	s.keepalive(ctx, ws, cancel)
	turn.Wait()
}

// SSHTransfer 在主机间传输文件并推送进度，断开连接即取消
func (s *WsService) SSHTransfer(w http.ResponseWriter, r *http.Request) {
	ws, err := upgradeWS(w, r, s.conf)
	if err != nil {
		s.log.Warn(s.t.Get("upgrade ssh transfer ws error"), slog.Any("err", err))
		return
	}
	defer func(ws *websocket.Conn) { _ = ws.CloseNow() }(ws)

	ctx, cancel := context.WithCancel(r.Context())
	defer cancel()

	req, err := readJSON[request.SSHTransfer](ctx, ws, 10*time.Second)
	if err != nil {
		_ = ws.Close(websocket.StatusNormalClosure, s.t.Get("failed to read params: %v", err))
		return
	}
	if req.SrcPath == "" || req.DstPath == "" {
		_ = ws.Close(websocket.StatusNormalClosure, s.t.Get("source and destination path are required"))
		return
	}
	if req.SrcID == req.DstID && req.SrcPath == req.DstPath {
		_ = ws.Close(websocket.StatusNormalClosure, s.t.Get("source and destination are the same file"))
		return
	}

	// 客户端断开时取消传输
	go func() {
		for {
			if _, _, rerr := ws.Read(ctx); rerr != nil {
				cancel()
				return
			}
		}
	}()

	// 节流推送进度，完成时必推
	var lastPush time.Time
	progress := func(transferred, total int64) {
		if transferred != total && time.Since(lastPush) < 500*time.Millisecond {
			return
		}
		lastPush = time.Now()
		_ = s.writeJSON(ctx, ws, map[string]any{
			"status":      "progress",
			"transferred": transferred,
			"total":       total,
		})
	}

	if err = s.sshRepo.TransferFile(ctx, req.SrcID, req.SrcPath, req.DstID, req.DstPath, progress); err != nil {
		_ = s.writeJSON(ctx, ws, map[string]any{
			"status": "error",
			"msg":    err.Error(),
		})
		_ = ws.Close(websocket.StatusNormalClosure, "")
		return
	}

	_ = s.writeJSON(ctx, ws, map[string]any{"status": "success"})
	_ = ws.Close(websocket.StatusNormalClosure, "")
}

func (s *WsService) ContainerTerminal(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.ContainerID](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	ws, err := upgradeWS(w, r, s.conf)
	if err != nil {
		s.log.Warn(s.t.Get("upgrade container terminal ws error"), slog.Any("err", err))
		return
	}
	defer func(ws *websocket.Conn) { _ = ws.CloseNow() }(ws)

	ctx, cancel := context.WithCancel(r.Context())
	defer cancel()

	// 优先使用 bash，stderr 仅在探测时静默
	turn, err := docker.NewTurn(ctx, ws, req.ID, []string{"/bin/sh", "-c", "if command -v bash >/dev/null 2>&1; then exec bash -i; else exec sh -i; fi"}, biz.ContainerSock(s.settingRepo))
	if err != nil {
		_ = ws.Close(websocket.StatusNormalClosure, s.t.Get("failed to start container terminal: %v", err))
		return
	}
	s.log.Info(s.t.Get("container exec session opened"), slog.String("type", biz.OperationTypeContainer), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("id", req.ID))

	go func() {
		//nolint:contextcheck
		defer turn.Close()
		_ = turn.Handle(ctx)
	}()

	s.keepalive(ctx, ws, cancel)
	turn.Wait()
}

func (s *WsService) ContainerImagePull(w http.ResponseWriter, r *http.Request) {
	ws, err := upgradeWS(w, r, s.conf)
	if err != nil {
		s.log.Warn(s.t.Get("upgrade image pull ws error"), slog.Any("err", err))
		return
	}
	defer func(ws *websocket.Conn) { _ = ws.CloseNow() }(ws)

	ctx, cancel := context.WithCancel(r.Context())
	defer cancel()

	req, err := readJSON[request.ContainerImagePull](ctx, ws, 0)
	if err != nil {
		_ = ws.Close(websocket.StatusNormalClosure, s.t.Get("failed to read params: %v", err))
		return
	}

	stream, err := s.containerImageRepo.PullStream(ctx, &req)
	if err != nil {
		// 错误经消息发送，关闭帧原因前端读不到且有长度限制
		_ = s.writeJSON(ctx, ws, map[string]any{
			"status": "error",
			"error":  s.t.Get("failed to pull image: %v", err),
		})
		_ = ws.Close(websocket.StatusNormalClosure, "")
		return
	}

	for msg, err := range stream {
		if err != nil {
			s.log.Warn(s.t.Get("image pull error"), slog.Any("err", err))
			_ = s.writeJSON(ctx, ws, map[string]any{
				"status": "error",
				"error":  err.Error(),
			})
			return
		}

		if msg.Error != nil {
			_ = s.writeJSON(ctx, ws, map[string]any{
				"status": "error",
				"error":  msg.Error.Message,
			})
			return
		}

		if err = s.writeJSON(ctx, ws, msg); err != nil {
			s.log.Warn(s.t.Get("write image pull progress error"), slog.Any("err", err))
			return
		}
	}
	s.log.Info(s.t.Get("image pulled"), slog.String("type", biz.OperationTypeContainer), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("name", req.Name))

	_ = s.writeJSON(ctx, ws, map[string]any{
		"status":   "complete",
		"complete": true,
	})
	_ = ws.Close(websocket.StatusNormalClosure, "")
}

// CertObtain 签发证书并实时推送进度
func (s *WsService) CertObtain(w http.ResponseWriter, r *http.Request) {
	s.handleCertWs(w, r, "obtain", func(ctx context.Context, id uint, cb func(string)) error {
		_, err := s.certRepo.ObtainAutoWithProgressCallback(ctx, id, cb)
		return err
	})
}

// CertRenew 续签证书并实时推送进度
func (s *WsService) CertRenew(w http.ResponseWriter, r *http.Request) {
	s.handleCertWs(w, r, "renew", func(ctx context.Context, id uint, cb func(string)) error {
		_, err := s.certRepo.RenewWithProgressCallback(ctx, id, cb)
		return err
	})
}

// PanelUpdate 升级面板并实时推送进度
func (s *WsService) PanelUpdate(w http.ResponseWriter, r *http.Request) {
	// 建连须在 app.Status 变更前完成
	ws, err := upgradeWS(w, r, s.conf)
	if err != nil {
		s.log.Warn(s.t.Get("upgrade panel update ws error"), slog.Any("err", err))
		return
	}
	defer func(ws *websocket.Conn) { _ = ws.CloseNow() }(ws)

	// 请求取消后仍能发出最终状态
	//nolint:contextcheck
	write := func(status string, progress biz.UpdateProgress) {
		ctx, cancel := context.WithTimeout(context.WithoutCancel(r.Context()), 5*time.Second)
		defer cancel()
		_ = s.writeJSON(ctx, ws, struct {
			Status string `json:"status"`
			biz.UpdateProgress
		}{status, progress})
	}

	if err = s.updatePanel(r.Context(), func(progress biz.UpdateProgress) { write("progress", progress) }); err != nil {
		write("error", biz.UpdateProgress{Message: err.Error()})
		_ = ws.Close(websocket.StatusNormalClosure, "")
		return
	}

	write("success", biz.UpdateProgress{})
	_ = ws.Close(websocket.StatusNormalClosure, "")

	tools.RestartPanel(r.Context())
}

// updatePanel 检查能否升级并执行
func (s *WsService) updatePanel(ctx context.Context, progress func(biz.UpdateProgress)) error {
	if offline, _ := s.settingRepo.GetBool(biz.SettingKeyOfflineMode); offline {
		return errors.New(s.t.Get("unable to update in offline mode"))
	}
	if s.taskRepo.HasRunningTask() {
		return errors.New(s.t.Get("background task is running, updating is prohibited, please try again later"))
	}
	release, err := s.backupRepo.LatestPanel()
	if err != nil {
		return errors.New(s.t.Get("failed to get the latest version: %v", err))
	}
	if release.URL == "" {
		return errors.New(s.t.Get("failed to get the latest version download link"))
	}

	return s.backupRepo.UpdatePanel(ctx, release, progress)
}

// followContainer 跟踪容器日志并转发到 WebSocket
func (s *WsService) followContainer(ctx context.Context, ws *websocket.Conn, id string) {
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()

	// 客户端断开时取消跟踪
	go func() {
		for {
			if _, _, rerr := ws.Read(ctx); rerr != nil {
				cancel()
				return
			}
		}
	}()
	s.keepalive(ctx, ws, cancel)

	// 只推送新增日志，历史日志由 /file/tail 加载
	if err := s.containerRepo.FollowLogs(ctx, id, &wsBinaryWriter{ctx: ctx, ws: ws}); err != nil {
		_ = ws.Close(websocket.StatusNormalClosure, err.Error())
		return
	}

	// 容器停止后日志随之结束
	_ = ws.Close(websocket.StatusNormalClosure, "")
}

// handleCertWs 处理证书操作的 WebSocket 会话
func (s *WsService) handleCertWs(
	w http.ResponseWriter,
	r *http.Request,
	action string,
	fn func(ctx context.Context, id uint, cb func(string)) error,
) {
	ws, err := upgradeWS(w, r, s.conf)
	if err != nil {
		s.log.Warn(s.t.Get("upgrade cert ws error"), slog.String("action", action), slog.Any("err", err))
		return
	}
	defer func() { _ = ws.CloseNow() }()

	// 签发中止会浪费 CA 速率限制额度，不随页面关闭取消
	ctx := context.WithoutCancel(r.Context())

	req, err := readJSON[request.ID](ctx, ws, 10*time.Second)
	if err != nil {
		_ = ws.Close(websocket.StatusNormalClosure, s.t.Get("failed to read params: %v", err))
		return
	}

	// 首次写失败后停止推送，避免重复记录 warn
	writeFailed := false
	progressCallback := func(msg string) {
		if writeFailed {
			return
		}
		if err := s.writeJSON(ctx, ws, map[string]any{
			"status": "progress",
			"msg":    msg,
		}); err != nil {
			writeFailed = true
			s.log.Warn(s.t.Get("write cert progress error"), slog.Any("err", err), slog.String("action", action))
		}
	}

	if err = fn(ctx, req.ID, progressCallback); err != nil {
		_ = s.writeJSON(ctx, ws, map[string]any{
			"status": "error",
			"msg":    err.Error(),
		})
		_ = ws.Close(websocket.StatusNormalClosure, "")
		return
	}

	_ = s.writeJSON(ctx, ws, map[string]any{
		"status": "success",
		"msg":    "success",
		"data":   nil,
	})
	_ = ws.Close(websocket.StatusNormalClosure, "")
}

// writeJSON 序列化后写入一条文本消息
func (s *WsService) writeJSON(ctx context.Context, c *websocket.Conn, v any) error {
	data, err := json.Marshal(v)
	if err != nil {
		return err
	}

	return c.Write(ctx, websocket.MessageText, data)
}

// keepalive 定时 ping 对端检测半开连接，失败即取消 ctx
func (s *WsService) keepalive(ctx context.Context, c *websocket.Conn, cancel context.CancelFunc) {
	go func() {
		ticker := time.NewTicker(30 * time.Second)
		defer ticker.Stop()

		for {
			select {
			case <-ctx.Done():
				return
			case <-ticker.C:
				pingCtx, pingCancel := context.WithTimeout(ctx, 10*time.Second)
				err := c.Ping(pingCtx)
				pingCancel()
				if err != nil {
					cancel()
					return
				}
			}
		}
	}()
}

// readLoop 阻塞直到客户端关闭连接
func (s *WsService) readLoop(ctx context.Context, c *websocket.Conn) {
	for {
		if _, _, err := c.Read(ctx); err != nil {
			_ = c.CloseNow()
			break
		}
	}
}

// wsBinaryWriter 将写入转发为 WebSocket 二进制帧
type wsBinaryWriter struct {
	ctx context.Context
	ws  *websocket.Conn
}

func (w *wsBinaryWriter) Write(p []byte) (int, error) {
	if err := w.ws.Write(w.ctx, websocket.MessageBinary, p); err != nil {
		return 0, err
	}
	return len(p), nil
}

func upgradeWS(w http.ResponseWriter, r *http.Request, conf *config.Config) (*websocket.Conn, error) {
	opts := &websocket.AcceptOptions{
		CompressionMode: websocket.CompressionContextTakeover,
	}

	// debug 模式不校验 origin，便于 vite 代理调试
	if conf.App.Debug {
		opts.InsecureSkipVerify = true
	}

	return websocket.Accept(w, r, opts)
}

// readJSON 读取一条消息并反序列化，timeout 为 0 时不限时
func readJSON[T any](ctx context.Context, c *websocket.Conn, timeout time.Duration) (T, error) {
	var v T
	if timeout > 0 {
		var cancel context.CancelFunc
		ctx, cancel = context.WithTimeout(ctx, timeout)
		defer cancel()
	}

	_, message, err := c.Read(ctx)
	if err != nil {
		return v, err
	}

	return v, json.Unmarshal(message, &v)
}
