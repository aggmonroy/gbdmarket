import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Search, SlidersHorizontal, Loader2, MessageCircle } from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { ProductCard } from "@/components/site/ProductCard";
import { ProductDetailDialog, type ProductLite } from "@/components/site/ProductDetailDialog";
import { BordadoPolicy } from "@/components/site/BordadoPolicy";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { buildWaUrl } from "@/lib/whatsapp";
import { activarSocio, socioActivo, enlaceSocio, type Socio } from "@/lib/socio";
import { crearSolicitudBordado } from "@/lib/embroidery.functions";

const searchSchema = z.object({
  cat: z.string().optional(),
  brand: z.string().optional(),
  q: z.string().optional(),
  p: z.string().optional(),
  socio: z.string().optional(),
  pedido: z.string().optional(),
});

export const Route = createFileRoute("/catalogo")({
  validateSearch: (s) => searchSchema.parse(s),
  head: () => ({
    meta: [
      { title: "Catálogo Completo · Cooperativa Gladys B. de Ducasa, R.L." },
      { name: "description", content: "Catálogo unificado: electrodomésticos, muebles y bordados personalizados. Busca por categoría o por nombre del producto." },
      { property: "og:title", content: "Catálogo Completo GBD" },
      { property: "og:description", content: "Todo nuestro catálogo en un solo lugar, con búsqueda por categoría y por nombre." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [{ rel: "canonical", href: "/catalogo" }],
  }),
  component: Catalogo,
});

function Catalogo() {
  const { socio: socioParam } = Route.useSearch();
  const [socio, setSocio] = useState<Socio | null>(null);

  useEffect(() => {
    if (socioParam) activarSocio(socioParam);
    setSocio(socioActivo());
  }, [socioParam]);

  return (
    <div className="container mx-auto px-4 lg:px-8 py-10">
      {socio && <SocioBanner socio={socio} />}
      <header className="mb-8">
        <h1 className="font-display text-3xl lg:text-4xl font-bold">Nuestro Catálogo</h1>
        <p className="text-muted-foreground mt-2 max-w-2xl">
          Todo nuestro catálogo en un solo lugar. Busca por categoría o escribe el nombre del producto.
        </p>
      </header>

      <CatalogoCompleto />
    </div>
  );
}

function SocioBanner({ socio }: { socio: Socio }) {
  const enlace = enlaceSocio(socio.slug);
  const compartir = async () => {
    try {
      if (typeof navigator !== "undefined" && navigator.share) {
        await navigator.share({ title: `Catálogo · ${socio.nombre}`, url: enlace });
        return;
      }
      await navigator.clipboard.writeText(enlace);
      toast.success("Enlace del catálogo copiado");
    } catch (e: any) {
      if (e?.name !== "AbortError") toast.error("No se pudo compartir el enlace");
    }
  };

  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/30 bg-primary-soft/40 p-4">
      <div className="min-w-0">
        <p className="font-display text-base font-bold">{socio.nombre}</p>
        <p className="text-xs text-muted-foreground">{socio.descripcion}</p>
      </div>
      <Button variant="outline" size="sm" onClick={compartir}>
        Compartir este catálogo
      </Button>
    </div>
  );
}

const BORDADOS_SLUG = "bordados";

function irAlFormularioBordados() {
  requestAnimationFrame(() => {
    document.getElementById("cotizar")?.scrollIntoView({ behavior: "smooth", block: "start" });
  });
}


/* ---------- CATÁLOGO COMPLETO ---------- */
function CatalogoCompleto() {
  const { cat, brand, q, p: sharedId } = Route.useSearch();
  const navigate = Route.useNavigate();
  const [selected, setSelected] = useState<ProductLite | null>(null);

  const { data: categories = [] } = useQuery({
    queryKey: ["categories"],
    queryFn: async () => {
      const { data, error } = await supabase.from("categories").select("*").order("display_order");
      if (error) throw error;
      return data ?? [];
    },
  });

  const { data: products = [], isLoading } = useQuery({
    queryKey: ["products", cat, brand],
    queryFn: async () => {
      let qb = supabase
        .from("products")
        .select("id,category_id,name,brand,model,code,description,features,price_cash,price_financed,stock,images,datasheet_url,manual_url,is_featured,is_published,views_count,quote_count,disponibilidad,created_at,updated_at, categories(slug,name)")
        .eq("is_published", true)
        .order("is_featured", { ascending: false });
      if (cat) {
        const catId = (await supabase.from("categories").select("id").eq("slug", cat).maybeSingle()).data?.id;
        if (catId) qb = qb.eq("category_id", catId);
      }
      if (brand) qb = qb.eq("brand", brand);
      const { data, error } = await qb;
      if (error) throw error;
      return data ?? [];
    },
  });

  const abiertoDesdeEnlace = useRef(false);
  useEffect(() => {
    if (!sharedId || abiertoDesdeEnlace.current) return;
    const encontrado = products.find((x: any) => x.id === sharedId);
    if (encontrado) {
      abiertoDesdeEnlace.current = true;
      setSelected(encontrado as any);
    }
  }, [sharedId, products]);

  const filtered = useMemo(() => {
    if (!q) return products;
    const needle = q.toLowerCase();
    return products.filter((p: any) =>
      [p.name, p.brand, p.model, p.code, p.categories?.name].filter(Boolean).join(" ").toLowerCase().includes(needle)
    );
  }, [products, q]);

  const brands = useMemo(
    () => Array.from(new Set(products.map((p: any) => p.brand).filter(Boolean))) as string[],
    [products]
  );

  const setSearch = (patch: Partial<{ cat: string; brand: string; q: string }>) => {
    navigate({
      search: (prev: any) => {
        const next: any = { ...prev, ...patch };
        Object.keys(next).forEach((k) => { if (!next[k]) delete next[k]; });
        return next;
      },
    });
  };

  const solicitarBordado = () => {
    if (cat !== BORDADOS_SLUG) setSearch({ cat: BORDADOS_SLUG });
    setTimeout(irAlFormularioBordados, 250);
  };

  const activos = [cat && "categoría", brand && "marca"].filter(Boolean).length;

  return (
    <div>
      <div className="mb-6 flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Buscar por nombre..."
            value={q ?? ""}
            onChange={(e) => setSearch({ q: e.target.value })}
            className="pl-9"
          />
        </div>

        <Sheet>
          <SheetTrigger asChild>
            <Button variant="outline" className="shrink-0 gap-2">
              <SlidersHorizontal className="h-4 w-4" />
              Filtros
              {activos > 0 && (
                <span className="grid h-5 min-w-5 place-items-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground">
                  {activos}
                </span>
              )}
            </Button>
          </SheetTrigger>
          <SheetContent side="left" className="w-[300px] overflow-y-auto sm:w-[340px]">
            <SheetHeader>
              <SheetTitle className="font-display">Filtrar catálogo</SheetTitle>
            </SheetHeader>

            <div className="mt-6 space-y-6">
              <FilterGroup title="Categoría">
                <FilterChip active={!cat} onClick={() => setSearch({ cat: "" })}>Todas</FilterChip>
                {categories.map((c: any) => (
                  <FilterChip key={c.id} active={cat === c.slug} onClick={() => setSearch({ cat: c.slug })}>
                    {c.name}
                  </FilterChip>
                ))}
              </FilterGroup>

              {brands.length > 0 && (
                <FilterGroup title="Marca">
                  <FilterChip active={!brand} onClick={() => setSearch({ brand: "" })}>Todas</FilterChip>
                  {brands.map((b) => (
                    <FilterChip key={b} active={brand === b} onClick={() => setSearch({ brand: b })}>
                      {b}
                    </FilterChip>
                  ))}
                </FilterGroup>
              )}

              {activos > 0 && (
                <Button variant="ghost" className="w-full" onClick={() => setSearch({ cat: "", brand: "" })}>
                  Limpiar filtros
                </Button>
              )}
            </div>
          </SheetContent>
        </Sheet>
      </div>

      <section>
        {cat === BORDADOS_SLUG && (
          <div className="mb-10">
            <FormularioBordados />
          </div>
        )}

        <div className="flex items-center justify-between mb-4 text-sm text-muted-foreground">
          <span>
            <SlidersHorizontal className="inline h-3.5 w-3.5 mr-1" />
            {filtered.length} producto{filtered.length === 1 ? "" : "s"}
          </span>
        </div>

        {isLoading && <div className="text-muted-foreground py-12 text-center">Cargando catálogo...</div>}

        {!isLoading && filtered.length === 0 && (
          <div className="rounded-xl border border-dashed border-border p-12 text-center">
            <h3 className="font-display font-semibold text-lg">No encontramos productos con esa búsqueda</h3>
            <p className="text-sm text-muted-foreground mt-2 max-w-md mx-auto">
              Prueba con otra categoría o escríbenos por WhatsApp y te asesoramos directamente.
            </p>
            <a
              href={buildWaUrl("linea-blanca", "Hola, necesito ayuda para encontrar un producto del catálogo.")}
              target="_blank" rel="noreferrer"
              className="mt-5 inline-flex items-center rounded-md bg-whatsapp px-4 py-2 text-sm font-semibold text-whatsapp-foreground hover:opacity-90"
            >
              Escribir por WhatsApp
            </a>
          </div>
        )}

        {!isLoading && filtered.length > 0 && (
          <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {filtered.map((p: any) => (
              <ProductCard
                key={p.id}
                product={p}
                esBordado={p.categories?.slug === BORDADOS_SLUG}
                onSolicitarBordado={solicitarBordado}
                onClick={() => setSelected(p)}
              />
            ))}
          </div>
        )}

      </section>

      <ProductDetailDialog
        open={!!selected}
        onOpenChange={(o) => !o && setSelected(null)}
        product={selected}
        esBordado={(selected as any)?.categories?.slug === BORDADOS_SLUG}
        onSolicitarBordado={solicitarBordado}
      />
    </div>
  );
}


function FilterGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="text-xs uppercase tracking-wider font-semibold text-muted-foreground mb-2">{title}</div>
      <div className="flex flex-wrap gap-1.5">{children}</div>
    </div>
  );
}

function FilterChip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={`text-xs px-3 py-1.5 rounded-full border transition ${
        active ? "bg-primary text-primary-foreground border-primary" : "bg-card border-border hover:border-primary/40"
      }`}
    >
      {children}
    </button>
  );
}

/* ---------- FORMULARIO DE COTIZACIÓN ---------- */
const cotizacionSchema = z.object({
  name: z.string().trim().min(2, "Tu nombre").max(100),
  phone: z.string().trim().min(6, "Teléfono válido").max(30),
  email: z.string().trim().email("Email inválido").max(255).optional().or(z.literal("")),
  description: z.string().trim().min(5, "Describe tu pedido").max(2000),
});
type CotizacionVals = z.infer<typeof cotizacionSchema>;

function FormularioBordados() {
  const { pedido } = Route.useSearch();
  const [submitting, setSubmitting] = useState(false);
  const [policyAccepted, setPolicyAccepted] = useState(false);
  const crearBordado = useServerFn(crearSolicitudBordado);
  const { register, handleSubmit, watch, reset, formState: { errors } } = useForm<CotizacionVals>({
    resolver: zodResolver(cotizacionSchema),
    defaultValues: { name: "", phone: "", email: "", description: "" },
  });

  useEffect(() => {
    const clave = "gbd-bordado-borrador";
    const vacio = { name: "", phone: "", email: "", description: "" };
    let restaurando = true;
    const leerBorrador = (texto: string | null) => {
      try {
        if (!texto) return null;
        const resultado = z.object({
          timestamp: z.number().finite(),
          name: z.string(), phone: z.string(), email: z.string(), description: z.string(),
        }).safeParse(JSON.parse(texto));
        if (!resultado.success) return null;
        const edad = Date.now() - resultado.data.timestamp;
        if (edad < 0 || edad >= 2 * 60 * 60 * 1000) return null;
        const { name, phone, email, description } = resultado.data;
        return { name, phone, email, description };
      } catch {
        return null;
      }
    };
    const guardar = (valores: Partial<CotizacionVals>) => {
      try {
        localStorage.setItem(clave, JSON.stringify({
          timestamp: Date.now(),
          name: valores.name ?? "", phone: valores.phone ?? "",
          email: valores.email ?? "", description: valores.description ?? "",
        }));
      } catch { /* El formulario sigue disponible si el almacenamiento está bloqueado. */ }
    };
    let valores = vacio;
    try {
      valores = leerBorrador(localStorage.getItem(clave)) ?? vacio;
    } catch { /* No depender del acceso al almacenamiento para restaurar el formulario. */ }
    if (pedido) {
      const propio = valores.description.split(/Diseño:|Solicitud de diseño propio/)[0]?.trim() ?? "";
      const diseno = pedido.slice(0, 2000);
      const texto = propio.slice(0, Math.max(0, 2000 - diseno.length - 2)).trimEnd();
      valores = { ...valores, description: `${texto ? `${texto}\n\n` : ""}${diseno}` };
    }
    reset(valores);
    restaurando = false;
    if (pedido) guardar(valores);
    const suscripcion = watch((actuales) => {
      if (!restaurando) guardar(actuales);
    });
    const sincronizar = (evento: StorageEvent) => {
      if (evento.storageArea !== localStorage || (evento.key !== clave && evento.key !== null)) return;
      const borrador = leerBorrador(evento.newValue);
      if (evento.newValue !== null && !borrador) return;
      restaurando = true;
      reset(borrador ?? vacio);
      restaurando = false;
    };
    window.addEventListener("storage", sincronizar);
    if (pedido) irAlFormularioBordados();
    return () => {
      suscripcion.unsubscribe();
      window.removeEventListener("storage", sincronizar);
    };
  }, [pedido, reset, watch]);

  const onSubmit = async (vals: CotizacionVals) => {
    if (!policyAccepted) { toast.error("Debes aceptar las condiciones de bordado y tiempos de entrega"); return; }
    setSubmitting(true);
    try {
      await crearBordado({ data: {
        name: vals.name,
        phone: vals.phone,
        email: vals.email || "",
        service_type: "Solicitud de cotización",
        quantity: 1,
        placement: "",
        notes: vals.description,
        consent: true,
        policy_accepted: true,
      } as any });
      try {
        localStorage.removeItem("gbd-bordado-borrador");
      } catch { /* El envío ya se completó aunque el almacenamiento no esté disponible. */ }
      toast.success("Solicitud enviada. Te contactaremos por WhatsApp.");

      const msg = [
        "Hola, quiero solicitar una cotización:",
        `Nombre: ${vals.name}`,
        `Tel: ${vals.phone}`,
        vals.email ? `Correo: ${vals.email}` : null,
        `Pedido: ${vals.description}`,
      ].filter(Boolean).join("\n");
      window.open(buildWaUrl("bordados", msg), "_blank");
    } catch (e: any) {
      toast.error("No se pudo enviar. Intenta nuevamente.");
      console.error(e);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section id="cotizar" className="rounded-2xl border border-border bg-card p-6 lg:p-10 shadow-soft max-w-3xl mx-auto">
      <h2 className="font-display text-2xl font-bold">Solicita tu cotización</h2>
      <p className="text-sm text-muted-foreground mt-1">
        Completa el formulario y recibirás respuesta por WhatsApp de inmediato.
      </p>

      <div className="mt-4">
        <BordadoPolicy compact />
      </div>

      <form onSubmit={handleSubmit(onSubmit)} className="mt-4 grid gap-4 sm:grid-cols-2">
        <Button asChild variant="outline" className="sm:col-span-2">
          <a href="https://claude.ai/artifact/5JkdQ2S1JxBUQBk1ABGdvN" target="_blank" rel="noreferrer">
            Elegir mi diseño de bordado
          </a>
        </Button>
        <Field label="Nombre" error={errors.name?.message}>
          <Input {...register("name")} placeholder="Tu nombre o empresa" />
        </Field>
        <Field label="WhatsApp" error={errors.phone?.message}>
          <Input {...register("phone")} placeholder="+507 ..." />
        </Field>
        <Field label="Email (opcional)" error={errors.email?.message}>
          <Input type="email" {...register("email")} placeholder="tu@correo.com" />
        </Field>
        <Field label="Descripción del pedido" error={errors.description?.message} className="sm:col-span-2">
          <Textarea {...register("description")} rows={4} placeholder="Cuéntanos qué necesitas o elige tu diseño con el botón de arriba" />
        </Field>

        <div className="sm:col-span-2">
          <BordadoPolicy accepted={policyAccepted} onChange={setPolicyAccepted} id="catalogo-bordado-policy" />
        </div>

        <Button type="submit" disabled={submitting || !policyAccepted} className="sm:col-span-2 bg-whatsapp text-whatsapp-foreground hover:bg-whatsapp/90" size="lg">
          {submitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <MessageCircle className="mr-2 h-4 w-4" />}
          Solicitar Cotización por WhatsApp
        </Button>
      </form>
    </section>
  );
}

function Field({ label, error, className = "", children }: { label: string; error?: string; className?: string; children: React.ReactNode }) {
  return (
    <div className={className}>
      <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{label}</Label>
      <div className="mt-1.5">{children}</div>
      {error && <div className="mt-1 text-xs text-destructive">{error}</div>}
    </div>
  );
}
