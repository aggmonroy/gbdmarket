## Warranty reports
- Supplier reports use a shared client-side table and image export, populated from the existing authorized warranty read; do not generate customer documents with AI or expose additional public data endpoints.
- Warranty supplier location and purchase details use the existing datos_proveedor JSON with a shared validated schema; purchase branch is separate from routing branch to preserve task assignment and follow-up destinations.
## Portal formats
- Supplier orders offer a client-generated PDF prepared before a separate save click, preserving mobile download activation without changing the printed form or adding endpoints.
- Receipt annexes are grouped client-side in batches of six with explicit print-page boundaries, keeping all images in their original order.
- Collaborator formats (Formatos module) are filled, printed and exported client-side without database persistence, so no extra endpoints or stored records are needed.
- Formats that must not be logged are listed in `FORMATOS_SIN_REGISTRO` (src/lib/formatos-nuevos.ts) and passed to `RegistroProvider` as `registrar={false}`, so skipping the daily log is one switch instead of per-editor logic.
- ID-card photos in letter formats are auto-cropped to the card's edge when picked or pasted (`bordeCedula` on a downscaled copy, then `ajusteCedula`; centered `recorteCedula` when no even background is found) and stored in the format draft, so print and image export need no object-fit support.
- Notes share the `MembreteNota` letterhead (hoja.tsx), and any format takes image attachments by rendering `<AnexosDe clave={storageKey} />` as the last child of its sheet, so attachments are saved with the logged document and printed on their own pages without per-format code.
- Sent notes are `formato_documentos` rows of the formats listed in `NOTAS` (src/lib/notas-registro.ts); the sequence number and delivery/receipt fields live in `nota_*` columns of that row, and `numeraNota` decides by issue date whether a number is assigned, so the notes log needs no second table and voiding works as for any document.
## Branch inventory
- System inventory and daily sales PDFs are parsed client-side with pdfjs (src/lib/inventario-pdf.ts) and stored as formato_documentos rows (inventario-sistema / reporte-ventas), so they appear in the daily log and can be voided like any document without a new table.
- Orders sent from the external supplier price list arrive as `/portal#pedido=<JSON>`; `src/lib/pedido-externo.ts` validates them with zod, parks them in localStorage and clears the hash, and only `PedidoEditor` consumes and deletes the pending order, so it survives the login step and is never applied twice. `#cotizacion=<JSON>` follows the same path with its own pending key, consumed only by the portal's `AsesorPage` (prop `recibirDeLista`); both hashes are captured in one pass so neither is lost when the address is cleared.
## Public data boundaries
- Keep gallery reads limited to active rows, settings reads limited to published keys and columns, and public quote inserts bounded by payload validation; this preserves public features without exposing drafts or accepting arbitrary records.
