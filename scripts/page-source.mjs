/*
 * ИСХОДНИК СТРАНИЦЫ для проверок. С новым оформлением она состоит из нескольких соседних файлов docs/: разметка, стили,
 * слова (view.mjs), графики, отрисовка, ИИ-разбор и руководство. Проверка, которая смотрит на «страницу», смотрит на все.
 */
import { readFileSync } from "node:fs";
export const PAGE_FILES=["index.html","page.css","view.mjs","score-view.mjs","score-line-v1.mjs","charts.mjs","app.mjs","ai.mjs","guide.html","guide.mjs"];
export const pageFile=name=>readFileSync(new URL(`../docs/${name}`,import.meta.url),"utf8").replace(/\r\n/g,"\n");
export const pageSource=()=>PAGE_FILES.map(pageFile).join("\n");
