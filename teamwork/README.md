# AI 工作室

用一棟辦公大樓看 AI agent 在做什麼：亮燈在做事、舉手在等你、熄燈在偷懶。

- 線上示範（假資料）：https://tysonrexlin.github.io/teamwork/
- 看自己電腦上的 agent：在這個資料夾執行 `node office.mjs`，打開 http://127.0.0.1:4747

## 檔案

| 檔案 | 用途 |
|---|---|
| `index.html`、`style.css`、`app.js` | 畫面。放在 GitHub Pages 上時顯示示範資料 |
| `office.mjs` | 在自己電腦上跑，收集 Herdr 和 Claude Code 的狀態。不用安裝套件，需要 Node 18 以上 |
| `agents/*.md` | 三個 Claude Code 同事的設定，複製到 `~/.claude/agents/` 就能用。研究員用 Haiku、工程師用 Sonnet、審查員用 Opus，改 `model` 那一行就能換 |

## 指令

```
node office.mjs              開張
node office.mjs --lan        同一個 Wi-Fi 的手機也能看，網址會帶鑰匙
node office.mjs --port 5000  換連接埠
node office.mjs hooks        印出 Claude Code 的 hooks 設定，合併進 ~/.claude/settings.json
```

換了連接埠時，`hooks` 也要加同樣的 `--port`，再重新貼一次設定。

## 在雲端用這三個同事

專案根目錄的 `.claude/agents/` 有同樣三份設定，在雲端開這個專案時會自動載入。改設定時兩邊都要改。

## 已知限制

- 同意權限後，Claude Code 要等那個動作做完才會回報，這段時間窗戶仍會顯示「在等你」。同時用 Herdr 就不會有這個問題。
- 「可能卡住」和「可能鬼打牆」是推測，跑很久的指令也會被標成卡住。
- 窗戶上的模型是 Claude Code 實際回報的，agent 第一次動作後才會出現。只從 Herdr 看到的 agent 不會顯示模型。
- 出勤紀錄只留在記憶體，重開 `office.mjs` 會重新計算。
