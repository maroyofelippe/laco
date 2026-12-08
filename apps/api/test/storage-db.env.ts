// Importado ANTES do app na suíte storage.e2e-spec.ts: o config.ts lê STORAGE_DRIVER ao ser carregado.
// Cada arquivo de teste do Jest tem seu próprio registro de módulos, então isso não afeta as outras suítes.
process.env.STORAGE_DRIVER = 'db';
