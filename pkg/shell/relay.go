package shell

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"math"

	"github.com/coder/websocket"
)

type controlMessage struct {
	Ping    bool `json:"ping"`
	Resize  bool `json:"resize"`
	Columns uint `json:"columns"`
	Rows    uint `json:"rows"`
}

// RelayInput 把 WebSocket 消息写入终端，就地处理 ping 和 resize
func RelayInput(ctx context.Context, ws *websocket.Conn, stdin io.Writer, resize func(rows, cols uint16) error) error {
	for {
		_, data, err := ws.Read(ctx)
		if err != nil {
			return fmt.Errorf("failed to read ws message: %w", err)
		}

		// 每条消息用新变量，Unmarshal 不清零缺失字段
		var msg controlMessage
		if json.Unmarshal(data, &msg) == nil && (msg.Ping || msg.Resize) {
			if msg.Ping {
				_ = ws.Write(ctx, websocket.MessageText, []byte(`{"pong":true}`))
			}
			if msg.Resize && msg.Columns > 0 && msg.Rows > 0 && msg.Columns <= math.MaxUint16 && msg.Rows <= math.MaxUint16 {
				if err = resize(uint16(msg.Rows), uint16(msg.Columns)); err != nil {
					return fmt.Errorf("failed to resize terminal: %w", err)
				}
			}
			continue
		}

		if _, err = stdin.Write(data); err != nil {
			return fmt.Errorf("failed to write to terminal stdin: %w", err)
		}
	}
}
