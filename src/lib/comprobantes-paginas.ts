/** Agrupa los anexos del arqueo sin perder su orden ni limitar el total. */
export function paginasComprobantes<T>(comprobantes: readonly T[]): T[][] {
  const paginas: T[][] = [];
  for (let i = 0; i < comprobantes.length; i += 6) {
    paginas.push(comprobantes.slice(i, i + 6));
  }
  return paginas;
}