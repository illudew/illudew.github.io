# E · 一生的物理学习与思考

一个无需账号和构建步骤的静态学习网站，连接 illudew 的物理与研究子站。

## 当前可用

- `index.html`：学习入口和按本地记录恢复的继续学习链接。
- `learn.html`：单摆六环节路线，包含先修自测、推导、分层提示、小角度理想模型、CSV 拟合、迁移练习与反思。
- `journal.html`：路线草稿、自评完成、手动重返日期、问题记录编辑/删除、JSON 备份恢复及 Markdown 导出。
- `resources.html`：十个子站的精选目录，可搜索与筛选。Pro、Mini 当前链接到仓库。
- `physics-map.html`：物理学综合思维导图。在分区总览中选择一个分区或展开全部知识点，再用可缩放画布查看直接连接或逐层追溯推导依据。支持公式检索和独立文字索引。
- `blueprint.html`：保留完整的终身学习建设理念和后续路线。

本轮完成的是首条可用学习路线与网站基础功能；完整学科课程、跨站全文检索、统一账号同步与自动推荐尚未实现，页面如实标明。

## 本地运行

在本仓库运行 `python3 -m http.server 8080`，通过 HTTP 打开，不能直接用 file:// 加载模块。
主站页面和交互无需依赖安装。子站使用 `/air/`、`/ultra/` 等根路径，部署在 `illudew.github.io` 根站点时对应同一账号的 Pages 项目。单独运行本仓库时，这些子站链接不在本服务器内；集成检查需要相邻项目或实际站点。

## 数据与计算

`data/pendulum.csv` 来自同一作者 Ultra 的单摆案例，为 21 条教学合成记录，不是真实测量。按长度平均周期后平方，再进行保留截距的等权 OLS。
默认结果：g ≈ 9.809277602262293 m/s²，条件 OLS 标准不确定度 ≈ 0.011414829373140823 m/s²。该不确定度不包含长度、校准、有限振幅等系统项。
浏览器拟合实现见 `assets/physics.mjs`，与 Ultra 的 Python 结果进行回归核对。

## 记录与隐私

记录保存在当前来源的 localStorage，键为 `illudew-life-physics-v1`，不会上传。子站的已有记录键保持独立。
备份版本为 1，最多 500 则问题、每则正文最多 12000 字符，总备份不超过 2 MB。
清除浏览器数据会丢失记录，建议导出备份。损坏的数据不会被自动覆盖；存储失败会显示提示并保留当前输入。冲突标签页会阻止覆盖并提示先复制、刷新、合并。
自评完成不是系统判定掌握。重返日期只是页面内提醒，不发送后台通知。

## 验证

`data/physics-formulas.txt` 收录各节点的 LaTeX 公式。`data/physics-topics.txt` 和 `data/physics-relations.txt` 的说明文字可以用 `$...$` 标记行内公式。运行 `python3 tools/build_physics_map.py` 校验引用、推导环路和公式，然后重新生成 `physics-map.html`。生成时通过 Node 调用随仓库提供的 KaTeX 0.19.1，产出浏览器可直接读取的 MathML。

```sh
node --test tests/core.test.mjs
python3 tools/build_physics_map.py --check
python3 tests/links.py
python3 tests/browser.py
```

核心测试使用 Node 标准库，验证比例关系、拟合结果、无效输入和记录保护。
链接检查验证本地文件与锚点；存在相邻子站 checkout 时也验证跨站目标。
浏览器测试使用 Python Playwright 和 `/usr/bin/chromium`，自行启动临时 HTTP 服务。覆盖六个页面的桌面和手机布局，以及导图的公式搜索、溯源、缩放、直达链接和文字索引。学习记录、诊断与拟合、备份恢复和保存失败提示也在临时浏览器上下文中验证。

## 部署

直接使用 GitHub Pages 从 `main` 的根目录发布，无额外构建步骤。推送成功只代表代码入库；线上部署状态需要另行确认。
内容纠错请提交仓库 issue，说明页面、原结论、问题和可核查依据。
