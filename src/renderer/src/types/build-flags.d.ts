// Constantes de build injetadas pelo `define` do Vite (e do vitest).
//
// `__ZOI_MOBILE__`: `true` so no bundle do viewer movel (`vite.mobile.config.ts`);
// `false` no renderer do Electron e nos testes. Cada bundle elimina o codigo do
// outro por constante. `__APP_VERSION__`: versao do `package.json`.
declare const __ZOI_MOBILE__: boolean
declare const __APP_VERSION__: string
