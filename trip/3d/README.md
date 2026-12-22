# 3D 旅程地圖

三個旅程頁共用的 3D 地圖。改行程、加地點都不需要編譯，改完直接推上去就會生效。

- `main.js` 入口，讀 `window.TRIP3D`，把地圖放進頁面的 `#slot3d`
- `engine.js` 鏡頭、手勢、地標泡泡、路線動畫
- `kit.js` 地形、水面、建築、樹、車船飛機等小零件
- `oahu.js` / `bangkok.js` / `christmas.js` 各地場景
- `oahu.bin` / `bangkok.bin` / `christmas.bin` 事先算好的地形、建築和陰影（手機直接讀，不用現場算）
- `tools/bake.mjs` 重新產生 `.bin`：只有改了場景檔裡 `sculpt` 的地形、建築、樹才要跑
- `coast.js` 海岸線（Natural Earth，公眾領域）
- `three.min.js` Three.js r188（MIT）

**改行程不用改 3D。** 圖示和路線是從頁面的行程文字自動產生的。
新增地點時，在該場景的 `places` 加一行 `[/店名/, 緯度, 經度]` 才會出現圖示；沒加就不顯示，不會亂標。

瀏覽器不支援 WebGL2 或檔案載不到時，3D 區塊會自己隱藏，行程照常可用。

**改了 `3d/` 裡任何檔案後**，把版本號加 1，手機才不會抓到舊檔（在 repo 根目錄，例如 2 → 3）：
`sed -i 's/?v=2/?v=3/g' trip/*.html trip/3d/*.js`
