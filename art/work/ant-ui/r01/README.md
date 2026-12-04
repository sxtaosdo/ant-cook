# P4060 v0.3.1 · A03 样本 r01

状态：第 6 次返工候选，待独立复审、未导入、未授权正式发布。工作包 shidai3-role-ui-artist/ui-art-produce 第 3 次，作者 shidai3-ui-artist；候选 HEAD 542f94cc11c65e1a55f451f1c5dca8a853061a30，工作树另有上游改动。

本轮本地原创，Blender 5.2.3 CPU Cycles 建模渲染图标；控件由 Python 标准库生成栅格分层。无外购素材、无外发、未嵌入字体。素材由本项目制作，供本项目使用；最终发行权属及许可由项目方确认。P0001 穗灯 v0.2 原图仅用于风格参考，不包含在导出中。图标源 ORA 仅包含三张独立栅格图层，不能编辑其三维几何、材质与灯光；此局限须独立审核判定。控件 ORA 分离阴影、边框、面及高光，但图层为栅格。

| asset id / 文件 | 尺寸 | SHA-256 | 源稿 / 状态 |
|---|---:|---|---|
| `source/home-entry-icons.ora` | 480×160 | `788cfd20aaa4269dad0d6187224ac5b8a29de658d9c985e22078d1824bbbf7b1` | 分层源稿；待独立复审 |
| `source/shared-controls.ora` | 768×624 | `149d156167ad0b1208be1616762271546e6db06dc62716b808a9bd9fbf306e1a` | 分层源稿；待独立复审 |
| `sliced/leaderboard-trophy.png` | 160×160 | `46af99b3218d43623aab571bf6b69244c17cca05598032a8204b69f0e4a2fea5` | home-entry-icons.ora；待独立复审 |
| `sliced/primary-button-disabled.png` | 240×112 | `68a808c60b33ec5c0fa251d4cf73401080f17825419f18563721da457507152a` | shared-controls.ora；待独立复审 |
| `sliced/primary-button-normal.png` | 240×112 | `670114463e035423d3c2864f98e52ef4f6111dbc3492bc3f847cd86ba3e379b7` | shared-controls.ora；待独立复审 |
| `sliced/primary-button-pressed.png` | 240×112 | `5afca0534873a56665b5b1afaf7ee20f12542af71eb32ab77af4d0afa9a00835` | shared-controls.ora；待独立复审 |
| `sliced/secondary-button-disabled.png` | 240×112 | `9714e5d9962b171f49bd9717f91b207e1fbd1424adc5aa688adb5417ea1e9e9a` | shared-controls.ora；待独立复审 |
| `sliced/secondary-button-normal.png` | 240×112 | `0aed149de3d1981018351e7cd0eb5cea62f15dff7f5a53951be10b1b841df5e7` | shared-controls.ora；待独立复审 |
| `sliced/secondary-button-pressed.png` | 240×112 | `ec4df59e6e66284f978b2589374eaa1f44faee628890b2efdafc9324db0b2155` | shared-controls.ora；待独立复审 |
| `sliced/settings-gear.png` | 160×160 | `cb1480979ac37137b890b391c9deaa409605fe3ac51b22f9882d2ebcf655ba0c` | home-entry-icons.ora；待独立复审 |
| `sliced/settings-panel.png` | 480×320 | `fd6e01ef08474a57b60f048fac370c19bf96f3b0045b32abcb3da1d3453ae1cc` | shared-controls.ora；待独立复审 |
| `sliced/shop-chest.png` | 160×160 | `16971c10a7653fa15d4b5d812493ab24eec82963ef87cf55ab5b23802b890bc9` | home-entry-icons.ora；待独立复审 |

## 切片与使用
图标固定比例完整显示，不做九宫格；建议 64×64 DU 槽位并实测轮廓识别。按钮 PNG 240×112，候选九宫格左右各 32 px、上下各 32 px；面板 PNG 480×320，候选九宫格四侧各 40 px。边缘透明和投影包含在画布内；中心为纯色区域，数值由绘制边界核定，尚未在 Creator 拉伸或最小尺寸读回，接入前需实测，不能视为已验证切片。按钮文案、禁用原因与状态由引擎绘制，不烘入图片。

## 验证和未完成
先渲出 160×160 透明齿轮，系统图像读取确认 PNG 160×160 且有 alpha；三图和面板人工打开，压缩包 unzip -t 通过，ORA stack.xml 和尺寸可解析。未在图像编辑器打开 ORA，未验证图层视觉复合及编辑器互操作性。当前执行环境 /usr/bin/python3 无 Pillow，故使用 Python 标准库；未验证 sRGB 配置文件。奖杯和齿轮视角偏俯视，奖杯与茶杯轮廓存在混淆风险，商城箱视觉辨识也待小尺寸审查。未经独立美术审核不得导入或用于运行。未做真实画面、九宫格引擎拉伸、两视口、文字对比、实机、性能与 Owner 验收。

## 第 4 次补充：可编辑三维源与复核（替代上文三维源缺失说明）

本轮在 PM attempt `033aededa8114786943e661c32160721` 批准的 A03 增补范围内新增 `source/home-entry-icons.blend`，SHA-256 `ddbe8ee7fa22c7876e7c0cfe637efafa56477ea68fc21690f804d417ec6ff70c`。沿用原本地原创 Blender 5.2.3 几何、材质、灯光和相机；来源与本项目使用许可同上，最终发行权属仍待项目方确认。三维源及导出均待独立美术复审。

重新打开该文件并逐场景离线渲染，均为 160×160 RGBA，逐像素与既有对应 PNG 完全相同（RGBA 差异像素分别为 0、0、0）。没有覆盖原 PNG。场景对象读回如下：

| 场景 | mesh（材质） | 相机；灯光 |
|---|---|---|
| settings-gear | gear body、tooth ×10（warm copper）；teal inset（deep teal）；center（cream） | Camera；Area、Area.001 |
| leaderboard-trophy | base（dark brown）；base trim（warm copper）；stem、Cone、Torus.001、Torus.002（gold）；Torus（cream） | Camera.001；Area.002、Area.003 |
| shop-chest | chest body（deep teal）；lid、strap ×2（warm copper）；lock（cream）；stud（dark brown） | Camera.002；Area.004、Area.005 |

审计临时文件 `/private/tmp/p4060-ui-art-4/audit.log`、同目录复渲染图。两份 ORA 和十张 PNG 的 SHA-256 与上表一致。协调者对原 ORA 的独立审计记录：3 与 30 层，原顺序复合分别与 mergedimage 像素一致；临时副本隐藏顶层、保存重开后图层与像素变化，审计副本 `/private/tmp/p4060-ora-audit.3bqbfkw_`。这是协调者回执，非本岗位图像编辑器兼容性复测。切片值仍为候选；引擎实际拉伸、双画布和同屏状态需在独立美术审查之后由接入与 QA 执行。

## 第 6 次独立复审返工（覆盖上文历史风险和旧散列）

原独立复审退回奖杯读形和主按钮禁用对比。奖杯改低相机俯角、双耳外展、加长杯脚，杯口由奶油色改暖铜；未改变其余两场景。原图 160×160 RGBA，34/64 px Lanczos 缩放在奶油和深棕底离线目视对比，双耳、杯脚、底座可见，34 px 深底仍需独立审核和实际同屏复看。临时真实对照 `/private/tmp/p4060-ui-art-6/comparison.png`（左旧右新；图中另有像素放大，非运行画面）。造型、光照由项目本地原创，参考与许可同上。

禁用面改为 `#E5D5B8`，引擎字色 `#594B3D`；PNG 内明确的文字承载区 x=32..207、y=32..79（含端点）所有像素均为不透明底色，逐点最差对比 **5.82:1**；接入必须将文字限于该区域且复测九宫格、遮罩、禁用原因及实际字体。PNG 240×112，文字未烘焙。

当前 Blender 源 `source/home-entry-icons.blend` SHA-256 `08349c6c352f0c919038fe9d00581a574e85ea7856fcdd94e02c109041005e3e`。Blender 5.2.3 重新打开：奖杯、齿轮、箱子各 7/13/6 mesh、各自相机和 2 灯；三场景重新渲染与相应 PNG RGBA 逐像素一致。两份 ORA 分别 3/30 层，按原顺序重合成与 mergedimage 一致；禁用按钮切片与对应合成一致。其他八张 PNG 散列与表一致，16 项灰盒散列逐项吻合原清单。源、PNG、层及原项目使用许可详见上表；历史第 4 次 .blend 哈希仅为旧版本。

当前未获新一轮独立美术裁决；Creator 导入、SpriteFrame/九宫格、实际双画布、可访问性、QA、性能及 Owner 验收均为后续节点。字体沿既有链，具体字体和分发许可需接入确认。
