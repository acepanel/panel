# AGENTS.md

本文件为在此仓库工作的编码代理提供指引，`CLAUDE.md` 是指向它的软链接。

AcePanel 是 Go 写的 Linux 服务器运维面板，前后端分离。后端：Go + go-chi + GORM（SQLite）+ Wire。前端在 `web/`：React 19 + TypeScript + Vite + Ant Design 6 + Tailwind CSS 4 + TanStack Query，构建产物经 `pkg/embed` 嵌进后端二进制。

## 协作约定

- 注释、回复用简体中文，提交说明和 PR 标题用英文。
- 只写代码，不创建 README、GUIDE、设计说明这类文档文件。
- 回复只说结论和必要信息，没被问到的不展开；改完直接结束，功能由维护者手动测试。
- 消除边界情况优于增加条件判断；只解决实际存在的问题，不为假想的场景加代码。
- 发现语义缺陷直接修，不为向后兼容保留错误行为。
- 不必处理命令注入、SQL 注入、文件上传这类问题：面板的登录用户都是服务器管理员。
- 不熟悉的库或功能，改代码前先查官方文档（Context7）或 GitHub 上的真实用例。

## 命令

后端，在仓库根目录执行：

- 构建：`go build -o ace ./cmd/ace`（面板）、`go build -o cli ./cmd/cli`（命令行工具）
- 测试：`go test ./...`，单个测试 `go test ./internal/biz/ -run TestCertRenewFromPath`
- Lint：`GOOS=linux golangci-lint run ./...`
- 依赖注入：改了构造函数或 `wire.go` 后执行 `go generate ./cmd/...`，校验用 `go tool wire check ./...`
- Mock：改了 `internal/biz` 里的接口后执行 `go run github.com/vektra/mockery/v3@v3.9.0`

面板只运行在 Linux，不少文件带 `//go:build linux`。在其它系统上构建和 lint 要加 `GOOS=linux`，否则这些文件不会被编译和检查。

前端，在 `web/` 目录执行，包管理器是 pnpm：

- `pnpm install`，`pnpm dev`（带热重载）
- `pnpm gettext:compile`：把 `.po` 编译成运行时读取的 JSON，`pnpm dev` 和 `pnpm build` 会先执行它
- 检查：`pnpm type-check`、`pnpm lint`（oxlint，会自动修复）、`pnpm format`（oxfmt）
- `pnpm build`：类型检查、打包，并把 `dist` 复制到 `pkg/embed/frontend`
- 前端没有单元测试

首次开发前准备配置：

```bash
cp config.example.yml config.yml
cd web && cp .env.production .env && cp config/proxy-config.example.ts config/proxy-config.ts
```

CI 会跑 golangci-lint、`go tool wire check`、带 `-race` 的全量测试、mock 是否最新、`pnpm lint` 和 `pnpm build`，提交前相关检查应当能过。

## 后端架构

依赖方向是 `route → service → biz ← data`：biz 定义接口和领域模型，data 实现接口。

- `internal/route`：路由表。每个端点是一条 `Endpoint`，除 Method、Path、Handler 外要写 Summary、Tags 和 `Describe[请求, 响应]()`，API 文档由此生成；默认要求登录，公开端点设 `Public: true`。
- `internal/service`：解析请求、调用 biz、组织响应，不放业务逻辑。统一用 `Bind[T](r)`、`Success`、`Error`、`ErrorSystem`、`Paginate`。
- `internal/request`：请求结构体和校验标签；自定义校验规则在 `internal/rule`。
- `internal/biz`：`XxxRepo` 接口、`XxxUsecase` 和模型。`internal/data`：Repo 的实现，数据库、文件和系统命令都在这一层。
- `internal/apps/<slug>`：子应用（Nginx、MySQL、Redis 等），实现 `types.App` 的 `Route` 和 `Status`，挂在 `/api/apps/<slug>`，公共逻辑在 `internal/apps/common`。
- `internal/command`：CLI 命令定义，逻辑在 service 的 `CliService`。
- `internal/job` 定时任务，`internal/taskqueue` 后台任务队列，`internal/migration` 数据库迁移，`internal/bootstrap` 启动装配。
- `pkg/webserver`：Web 服务器抽象，nginx、apache、caddy、openlitespeed 各是一个方言。网站和证书逻辑通过 `webserver.Get(类型)` 取方言，不直接拼某一种服务器的配置。
- `pkg/` 下其余是与面板业务无关的独立工具包。

新增功能按层落位：route 加端点、service 加方法、biz 加接口和用例、data 加实现，再到各层的 `wire.go` 里 `Provide` 新的构造函数。动手前先读同层一个相近的现有实现。

容易踩的坑：

- 模型加字段后，要在 `internal/migration/v1.go` 末尾追加一条迁移（ID 形如 `20261116-add-cert-path`，内容是 `AutoMigrate`），否则已安装的面板不会加列。
- 校验器开了严格 required，`required` 会拒绝零值。规则之间用 `&&` 连接，跨字段规则引用 Go 字段名，如 `required_if:Auth,true`、`required_with:CertPath`。新字段的显示名登记在 `internal/request/attributes.go`。
- `internal/mocks` 里的 mock 带编译期接口断言，biz 接口一改不重新生成就编译不过。
- 测试断言用 `github.com/libtnb/assert` 的 `check` 和 `must`。mock 上没设桩的方法被调用会 panic，可以借此断言“不应调用”。

## 后端约定

- 对外返回或写进日志的文案都用 `t.Get("english text")`，msgid 必须是字符串字面量，翻译提取靠它。
- 操作日志：变更类操作成功后在 biz 层记一条，读操作（列表、详情、配置、日志查看）在 service 层记。写法：

  ```go
  uc.log.Info(uc.t.Get("cert uploaded"), slog.String("type", OperationTypeCert), slog.Uint64("operator_id", OperatorID(ctx)), slog.Uint64("id", uint64(cert.ID)))
  ```

  删除、清空、卸载这类用 `Warn`；后台任务的 `operator_id` 写 0；属性名用 snake_case，不记密码、密钥、令牌。
- 只为某个类型服务的辅助函数写成它的未导出方法，不堆包级函数；新声明放到所属位置，不追加在文件末尾。
- 注释只写非显然的原因，一行以内；`//nolint:xxx` 后面不带理由。
- 集合处理用 `github.com/samber/lo`。
- 某种 Web 服务器不支持的配置项：前端不显示，后端不写入。

## 前端约定

组件与导入：

- 全部显式 import，没有自动导入和全局组件，`@/utils` 下的工具从具体文件导入。组件写成默认导出的函数，受控属性是 `value` 加 `onChange`，弹窗是 `open` 加 `onOpenChange`。
- 共用组件在 `src/components`：`system` 是按钮、弹窗、表格、页面容器这类基础件，`common` 是业务件。动手前先找现成的，再照同类页面的排布写，列表页参考 `views/website/ListView.tsx`，表单页参考 `views/setting`。
- 注释默认不写，要写就一行一句，只写非显然的原因。
- 页面路由写在各模块的 `views/<模块>/route.ts`，自动收集；子应用页面是 `views/apps/<slug>/IndexView.tsx`；接口定义在 `src/api/panel/<模块>/index.ts`，子应用的在 `src/api/apps/<slug>/index.ts`。

请求与状态：

- 读取用 `useQuery`，`queryKey` 写成 `[模块, 接口方法名, ...全部参数]`，`queryFn` 写成箭头函数；分页列表用 `usePagedTable`，批量删除用 `useBulkDelete`，轮询用 `refetchInterval`。
- 写操作在事件处理函数里 `await` 接口，成功后 `queryClient.invalidateQueries` 让相关列表重取。接口返回的数据不可变，不直接改行对象。
- 不写 `onError`，错误已全局提示；事件处理函数里的失败直接向上抛，自行展示错误时给接口传 `noAlert`。
- `useEffect` 只用于订阅、定时器和第三方实例，不用来同步派生状态或在弹窗打开时重置表单。
- 跨页面的状态放 `src/stores`（zustand），组件内用细粒度 selector 读取。
- 固定的顶部标签页切走后页面保留，但 effect 会清理，终端、日志、编辑器这类要继续运行的用 `useRetained`；页面内不用 `useLocation`，切走后取到的是别的页面的地址。

页面排布：

- 页面用 `PageContainer`，顶层标签的选中项用 `usePageTab`，从别的页面直达某个标签用 `openPage(路径, 标签)`；页内二级标签用 `SubTabs`，随标签变化的按钮放进 `SubTabsExtra`；可关闭的多开标签用 `SessionTabs`。
- 列表页：`TableToolbar` 左侧放主按钮、次要按钮和 `BulkDeleteButton`，右侧 `extra` 放筛选、`SearchInput` 和 `RefreshButton`；创建、添加类主按钮带 `PlusOutlined`，列表为空时在 `emptyText` 里再放一次。名称做成链接，点开编辑或详情。
- 表单页：分组用 `FormSection`，字段放进 `FormGrid` 分列；整页保存用 `FormActions`，单项保存用 `SaveField`，没有修改时不能保存；多标签的编辑弹窗给 `AppModal` 传 `fill`。
- 卡片只用默认尺寸且通栏，不写 `size` 和 `max-w-*`，卡片不套卡片。
- 配置编辑用 `ConfigEditorPane`，参数调优用 `ConfigTuneForm`，应用的“运行状态”标签依次放 `ServiceStatus`、`LoadStatusTable`、`ServiceUsage`，各应用不另写。
- 应用的日志一律放在最后一个标签 `logs`，不放进第一个标签，用 `ClearableLog`，有几种日志时在其中切换。
- 可选可填的输入框用 `SuggestInput`，密码用 `PasswordInput`，路径用 `PathPicker`，键值对用 `KeyValueEditor` 或 `PairInput`。
- 状态颜色：正常为绿，部分异常或即将到期为橙，失败为红，停止、停用、取消为灰。

交互：

- 点击后发请求的按钮用 `<AppButton>`，处理函数写成 `async` 并 `await` 请求，按钮自动进入加载态，不手写 loading 变量；`ConfirmDialog` 的触发按钮同样用它，`onConfirm` 也要返回 Promise。
- 其它由用户操作触发请求的控件请求期间同样要禁用并显示加载态，表格行内的按行记状态：开关用 `AppSwitch`，失焦保存的输入框用 `InlineInput`，操作列用 `RowActions`，其余用 `useMutation` 的 `isPending`；没有触发按钮的确认操作（右键菜单、快捷键）把请求放进 `confirmDelete`、`confirmAction` 的 `onConfirm`。
- 确认按钮写具体动作（“删除”“重启”），内容写明对象和后果；`danger` 只用于不可恢复的操作。
- 提交后台任务后调用 `notifyTaskSubmitted`；批量操作用 `runBulk` 汇总失败原因，失败的项保留勾选。
- 页面、弹窗主体的读取用 `muteAlert` 静默请求，数据未就绪时返回 `<LoadState error={error} onRetry={refetch} />`；列表区只处理失败时用 `LoadError`。
- 提示和命令式弹窗从 `@/utils/feedback` 导入 `message`、`modal`、`notification`，不用 antd 的静态方法。
- 弹窗用 `<AppModal size="sm|md|lg|full">`，不直接写 `Modal`；关闭即销毁，内容拆成内部组件，在挂载时取初值，底部用 `ModalFooter`，打开后自动聚焦第一个输入框。
- 表单用 antd `Form`，`layout="vertical"`，提交时取 `form.getFieldsValue(true)`，不传 `true` 会丢掉没渲染的字段。
- 响应式：手机断点 768px，样式用 `md:`、`max-md:`，逻辑用 `useResponsive()` 的 `isMobile` 判断；栅格用 Tailwind 的 `grid`。
- 表格用 `<DataTable>`，定宽列写 `width`，其余写 `minWidth`，按中英文里更长的那份文案估算，避免表头换行。

样式与文案：

- 用户可见的文案都用 `$gettext('English text')` 包裹，从 `@/utils/gettext` 导入，源文案写英文，变量写成 `%{ name }`。只能在组件或函数内调用，写在模块顶层时译文还没加载。同一句英文在不同场景含义不同时，用 `$pgettext('context', 'English text')` 区分。
- 样式用 Tailwind 工具类，主题变量在 `src/styles/theme.css`，antd 的主题在 `src/design`，两边的取值要一致，深色由主题变量切换。工具类的层级高于 antd，不用 `!important`；工具类写不了的用 CSS Modules。
- 尺寸写 rem 或 Tailwind 的档位，不写 px，宽屏会整体放大；只接受数字的属性用 `usePx()` 换算，`DataTable` 的列宽照常写数字。
- 字号只用 `text-xs`（辅助）、`text-base`（正文）、`text-lg`（标题）、`text-xl`（数字）、`text-2xl`（大数字），更大的只给图标和特大数字，字重只用 400 和 `font-semibold`（标题、表头等需要强调的文字），数字不加粗；按钮等控件用默认尺寸，`size="large"` 只用于登录页和顶栏图标。
- 图标从 `@ant-design/icons` 具名导入，应用与运行环境的图标用 `<LocalIcon>`。

## 翻译

译文和 `.pot` 文件（`web/src/locales/`、`pkg/embed/locales/`）由 Crowdin 和手动触发的 L10n 工作流（`.github/workflows/l10n.yml`）维护，不要手动编辑。新文案在译文同步之前显示英文原文，属于正常现象。

## 提交

提交说明用英文，写成 `type(scope): summary`，正文分点写用户能感知到的变化。
