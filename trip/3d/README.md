# 3D 旅程地圖

三個旅程頁共用的 3D 地圖，不需要編譯，改完直接推上去就會生效。

- `main.js` 入口，讀 `window.TRIP3D`，把地圖放進頁面的 `#slot3d`
- `engine.js` 鏡頭、手勢、地標泡泡、路線動畫
- `kit.js` 地形、水面、建築、樹、車船飛機等小零件
- `oahu.js` / `bangkok.js` / `christmas.js` 各地場景
- `coast.js` 海岸線（Natural Earth，公眾領域）
- `three.min.js` Three.js r188（MIT）

**改行程不用改 3D。** 圖示和路線是從頁面的行程文字自動產生的。
新增地點時，在該場景的 `places` 加一行 `[/店名/, 緯度, 經度]` 才會出現圖示；沒加就不顯示，不會亂標。

瀏覽器不支援 WebGL2 或檔案載不到時，3D 區塊會自己隱藏，行程照常可用。
