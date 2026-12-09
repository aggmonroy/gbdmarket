ALTER TABLE public.formato_documentos
  ADD COLUMN nota_numero integer,
  ADD COLUMN nota_destinatario text,
  ADD COLUMN nota_fecha_entrega date,
  ADD COLUMN nota_recibido_por text,
  ADD COLUMN nota_fecha_recibo date;

CREATE UNIQUE INDEX formato_documentos_nota_numero_key
  ON public.formato_documentos (nota_numero)
  WHERE nota_numero IS NOT NULL;

CREATE INDEX formato_documentos_notas_fecha_idx
  ON public.formato_documentos (fecha, nota_numero)
  WHERE nota_numero IS NOT NULL;