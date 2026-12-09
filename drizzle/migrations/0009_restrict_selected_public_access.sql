ALTER POLICY "Pool de ambientaciones visible para todos"
ON public.home_gallery_pool
USING (is_active = true);

DROP POLICY "Public read site settings" ON public.site_settings;
DROP POLICY "Admins manage site settings" ON public.site_settings;

CREATE POLICY "Public published settings"
ON public.site_settings FOR SELECT TO anon
USING (key IN ('branding', 'seo', 'contact'));

CREATE POLICY "Published settings and admin reads"
ON public.site_settings FOR SELECT TO authenticated
USING (key IN ('branding', 'seo', 'contact') OR (SELECT public.has_role((SELECT auth.uid()), 'admin')));

CREATE POLICY "Admin insert settings"
ON public.site_settings FOR INSERT TO authenticated
WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'admin')));

CREATE POLICY "Admin update settings"
ON public.site_settings FOR UPDATE TO authenticated
USING ((SELECT public.has_role((SELECT auth.uid()), 'admin')))
WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'admin')));

CREATE POLICY "Admin delete settings"
ON public.site_settings FOR DELETE TO authenticated
USING ((SELECT public.has_role((SELECT auth.uid()), 'admin')));

REVOKE SELECT ON public.site_settings FROM PUBLIC, anon, authenticated;
REVOKE SELECT (id, key, value, created_at, updated_at, draft_value, has_draft)
ON public.site_settings FROM PUBLIC, anon, authenticated;
GRANT SELECT (key, value) ON public.site_settings TO anon, authenticated;
GRANT ALL ON public.site_settings TO service_role;

ALTER POLICY "cotizaciones_public_insert"
ON public.cotizaciones
WITH CHECK (
  tipo_cliente IN ('asociado', 'colaborador', 'tercero', 'gobierno')
  AND modo IN ('ver', 'imprimir')
  AND CASE WHEN jsonb_typeof(productos) = 'array' THEN
    jsonb_array_length(productos) BETWEEN 1 AND 100
    AND octet_length(productos::text) <= 500000
    AND NOT jsonb_path_exists(productos, '$[*] ? (@.type() != "object" || !exists(@.nombre) || @.nombre.type() != "string")')
    AND NOT jsonb_path_exists(productos, '$[*] ? (!(@.nombre like_regex "^.{1,200}$" flag "s"))')
  ELSE false END
  AND (cliente IS NULL OR (jsonb_typeof(cliente) = 'object' AND octet_length(cliente::text) <= 20000))
  AND (capacidad IS NULL OR (jsonb_typeof(capacidad) = 'object' AND octet_length(capacidad::text) <= 10000))
);