import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { borrarCotizacionPendiente, leerCotizacionPendiente, type ArticuloPedido } from "@/lib/pedido-externo";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { ClipboardCheck } from "lucide-react";
import { crearCotizacionInterna } from "@/lib/tareas.functions";
import { Plus, Calculator, Users, UserCheck, Eye, EyeOff, AlertTriangle, X, User, BadgeCheck, Landmark } from "lucide-react";
import {
  calcularProducto,
  calcularTotales,
  calcularGobierno,
  clienteVacio,
  fmt,
  nuevoProducto,
  PLAZOS,
  type CalculadoProducto,
  type CapacidadInfo,
  type ClienteInfo,
  type ProductoInput,
  type TipoCliente,
  esAsociado,
  esGobierno,
} from "@/lib/pricing-gbd";
import { Header } from "@/components/calculadora/Header";
import { ProductoForm } from "@/components/calculadora/ProductoForm";
import { VistaCliente } from "@/components/calculadora/VistaCliente";
import { ActionBar } from "@/components/calculadora/ActionBar";
import { EnlaceGeneradorCard } from "@/components/calculadora/EnlaceGeneradorCard";
import { GobiernoSeccion } from "@/components/calculadora/GobiernoSeccion";
import { ProductoPicker, type ProductoCatalogo } from "@/components/calculadora/ProductoPicker";
import { ListaProveedoresCard } from "@/components/calculadora/ListaProveedoresCard";
import { agregarArticulosACotizacion, cotizacionTieneArticulos } from "@/lib/lista-proveedores-producto";
import type { ArticuloCopiado } from "@/lib/lista-proveedores";
import { guardarPreciosCotizacionProductos } from "@/lib/productos-portal.functions";



export type AsesorInicial = {
  tipoCliente?: TipoCliente;
  cliente?: ClienteInfo;
  productos?: ProductoInput[];
};

export function AsesorPage({
  token,
  permitirBordados = false,
  inicial,
  encabezado,
  onFinalizar,
  finalizando,
  etiquetaFinalizar = "Finalizar cotización",
  recibirDeLista,
}: {
  /**
   * Solo en el portal: al montar y cada vez que cambia, la calculadora toma la cotización
   * pendiente enviada desde la lista de precios (#cotizacion=).
   */
  recibirDeLista?: number;
  token?: string;
  permitirBordados?: boolean;
  inicial?: AsesorInicial;
  encabezado?: ReactNode;
  onFinalizar?: (payload: {
    tipoCliente: TipoCliente;
    cliente: ClienteInfo;
    productos: ProductoInput[];
    capacidad?: CapacidadInfo;
  }) => void;
  finalizando?: boolean;
  etiquetaFinalizar?: string;
} = {}) {
  const [vista, setVista] = useState<"asesor" | "cliente">("asesor");
  const [tipoCliente, setTipoCliente] = useState<TipoCliente>(inicial?.tipoCliente ?? "asociado");
  const [productos, setProductos] = useState<ProductoInput[]>(
    inicial?.productos?.length ? inicial.productos : [nuevoProducto()]
  );
  const [plazoElegido, setPlazoElegido] = useState(12);
  const [modalCapacidad, setModalCapacidad] = useState(false);
  const [ingreso, setIngreso] = useState("");
  const [deudaActual, setDeudaActual] = useState("");
  const [cliente, setCliente] = useState<ClienteInfo>(inicial?.cliente ?? clienteVacio());
  const updateCliente = (field: keyof ClienteInfo, value: string) =>
    setCliente((c) => ({ ...c, [field]: value }));

  const calculados: CalculadoProducto[] = useMemo(
    () => productos.map((p) => ({ ...p, calc: calcularProducto(p) })),
    [productos]
  );

  const totales = useMemo(() => calcularTotales(calculados, tipoCliente), [calculados, tipoCliente]);

  const updateProducto = (id: string, field: keyof ProductoInput, value: string | number) => {
    setProductos((prev) => prev.map((p) => (p.id === id ? { ...p, [field]: value } : p)));
  };
  const removeProducto = (id: string) => {
    setProductos((prev) => (prev.length > 1 ? prev.filter((p) => p.id !== id) : prev));
  };
  const addProducto = () => setProductos((prev) => [...prev, nuevoProducto()]);
  const [buscador, setBuscador] = useState(false);

  // Cotización interna guardada como "cotización activa" en Solicitudes Activas.
  const crearCotFn = useServerFn(crearCotizacionInterna);
  const guardarPreciosFn = useServerFn(guardarPreciosCotizacionProductos);
  const [guardandoCot, setGuardandoCot] = useState(false);
  const [numeroCot, setNumeroCot] = useState<string | null>(null);

  /** Añade a la cotización un artículo escogido del catálogo con su ficha. */
  const addDesdeCatalogo = (p: ProductoCatalogo) =>
    setProductos((prev) => [
      ...prev,
      {
        ...nuevoProducto(),
        catalogProductId: p.id,
        nombre: p.name,
        descripcion: p.description || [p.brand, p.model && `Modelo ${p.model}`].filter(Boolean).join(" · "),
        referencia: p.model || p.code || "",
        imagen: p.images?.[0] || "",
        precioProveedor: p.quote_price_provider ? String(p.quote_price_provider) : "",
        precioEtiqueta: p.quote_price_label ? String(p.quote_price_label) : p.price_cash ? String(p.price_cash) : "",
        precioUnitario: p.quote_price_label ? String(p.quote_price_label) : p.price_cash ? String(p.price_cash) : "",
        flete: p.quote_freight ? String(p.quote_freight) : "0",
        instalacion: p.quote_installation ? String(p.quote_installation) : "0",
      },
    ]);

  /** Artículos copiados de la lista de proveedores: reemplazan la fila vacía inicial. */
  const addDesdeListaProveedores = (arts: ArticuloCopiado[]) =>
    setProductos((prev) => agregarArticulosACotizacion(prev, arts));

  // Cotización enviada desde la lista de precios: se agrega una sola vez y se borra el pendiente.
  const [pendienteLista, setPendienteLista] = useState<ArticuloPedido[] | null>(null);
  const recibirPendiente = (arts: ArticuloPedido[], nueva: boolean) => {
    borrarCotizacionPendiente();
    setPendienteLista(null);
    if (nueva) {
      // Cotización nueva: tampoco quedan los datos del cliente anterior.
      setCliente(clienteVacio());
      setIngreso("");
      setDeudaActual("");
      setNumeroCot(null);
      setProductos(agregarArticulosACotizacion([], arts));
    } else addDesdeListaProveedores(arts);
    toast.success(arts.length === 1 ? "Se agregó 1 artículo a la cotización" : `Se agregaron ${arts.length} artículos a la cotización`);
  };
  useEffect(() => {
    if (recibirDeLista === undefined) return;
    const arts = leerCotizacionPendiente();
    if (!arts) return;
    if (cotizacionTieneArticulos(productos)) setPendienteLista(arts);
    else recibirPendiente(arts, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recibirDeLista]);

  const cuotaElegida = totales.planTotal.find((x) => x.meses === plazoElegido);

  const capacidad = useMemo(() => {
    const ing = Number(ingreso) || 0;
    const deuda = Number(deudaActual) || 0;
    const tope = esAsociado(tipoCliente) ? 0.35 : 0.25;
    const limiteCuota = ing * tope - deuda;
    const cuotaProp = cuotaElegida ? cuotaElegida.cuotaMensual : 0;
    return { tope, limiteCuota, cuotaProp, aprueba: limiteCuota >= cuotaProp && ing > 0 };
  }, [ingreso, deudaActual, tipoCliente, cuotaElegida]);

  const capacidadInfo: CapacidadInfo | undefined = useMemo(() => {
    const ing = Number(ingreso) || 0;
    if (ing <= 0) return undefined;
    return {
      ingreso: ing,
      deudaActual: Number(deudaActual) || 0,
      plazoMeses: plazoElegido,
      cuotaPropuesta: capacidad.cuotaProp,
      topePct: capacidad.tope,
      limiteCuota: capacidad.limiteCuota,
      aprueba: capacidad.aprueba,
    };
  }, [ingreso, deudaActual, plazoElegido, capacidad]);


  const contadoTotal = esAsociado(tipoCliente) ? totales.promoAsociado : totales.promoTercero;
  const creditoTotal = esAsociado(tipoCliente) ? totales.precioCreditoAsociado : totales.precioCreditoTercero;

  /**
   * Guarda la cotización como "cotización activa" (tarea pendiente).
   * Se ejecuta automáticamente al generar el enlace para el cliente y
   * también desde el botón manual. Solo se registra una vez.
   */
  const guardarCotizacionActiva = async (silencioso = false) => {
    if (!token || onFinalizar || numeroCot || guardandoCot) return;
    setGuardandoCot(true);
    try {
      await guardarPreciosFn({ data: { token, productos } });
      const total =
        tipoCliente === "gobierno" ? calcularGobierno(productos).total : contadoTotal;
      const r: any = await crearCotFn({
        data: {
          token,
          cliente: cliente.nombre || "",
          tipo_cliente: tipoCliente,
          total: total.toFixed(2),
          resumen: productos
            .map((p, i) => `${p.cantidad || 1} × ${p.nombre || `Producto ${i + 1}`}`)
            .join(", "),
        } as any,
      });
      setNumeroCot(r.numero_orden);
      toast.success(`Cotización activa ${r.numero_orden} creada`);
    } catch (e: any) {
      if (!silencioso) toast.error(e?.message ?? "No se pudo guardar la cotización");
    } finally {
      setGuardandoCot(false);
    }
  };

  return (
    <div className="rounded-xl overflow-hidden border border-[#DBE2EB] bg-[#F4F9FF] text-[#071123]" style={{ fontFamily: "'Inter', system-ui, sans-serif" }}>
      <AlertDialog open={!!pendienteLista}>
        <AlertDialogContent onEscapeKeyDown={(e) => e.preventDefault()}>
          <AlertDialogHeader>
            <AlertDialogTitle>Ya tienes una cotización empezada</AlertDialogTitle>
            <AlertDialogDescription>
              {pendienteLista?.length === 1
                ? "Llegó 1 artículo desde la lista de precios."
                : `Llegaron ${pendienteLista?.length ?? 0} artículos desde la lista de precios.`}{" "}
              ¿Los agrego a la cotización que ya tienes o empiezo una nueva?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogAction className="border border-input bg-background text-foreground hover:bg-accent" onClick={() => pendienteLista && recibirPendiente(pendienteLista, true)}>
              Empezar cotización nueva
            </AlertDialogAction>
            <AlertDialogAction onClick={() => pendienteLista && recibirPendiente(pendienteLista, false)}>Agregar a la cotización actual</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <Header>
        <button
          onClick={() => setVista(vista === "asesor" ? "cliente" : "asesor")}
          className="flex items-center gap-2 bg-[#1F6DD8] hover:bg-[#0054BD] transition-colors px-4 py-2.5 rounded-full text-sm font-bold shadow-md"
        >
          {vista === "asesor" ? <Eye size={16} /> : <EyeOff size={16} />}
          {vista === "asesor" ? "Vista Asesor" : "Vista Cliente"}
        </button>
      </Header>

      <div className="max-w-5xl mx-auto px-4 py-6 space-y-6">
        {encabezado}
        <div className="bg-white rounded-xl border border-[#DBE2EB] p-4">
          <p className="text-xs font-bold uppercase tracking-wide text-[#535E6F] mb-2">Tipo de cliente</p>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => setTipoCliente("asociado")}
              className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-lg text-sm font-bold border transition-colors ${
                tipoCliente === "asociado" ? "bg-[#1F6DD8] text-white border-[#1F6DD8]" : "bg-white text-[#535E6F] border-[#DBE2EB]"
              }`}
            >
              <UserCheck size={16} /> Asociado
            </button>
            <button
              onClick={() => setTipoCliente("colaborador")}
              className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-lg text-sm font-bold border transition-colors ${
                tipoCliente === "colaborador" ? "bg-[#1F6DD8] text-white border-[#1F6DD8]" : "bg-white text-[#535E6F] border-[#DBE2EB]"
              }`}
            >
              <BadgeCheck size={16} /> Colaborador GBD
            </button>
            <button
              onClick={() => setTipoCliente("tercero")}
              className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-lg text-sm font-bold border transition-colors ${
                tipoCliente === "tercero" ? "bg-[#1F6DD8] text-white border-[#1F6DD8]" : "bg-white text-[#535E6F] border-[#DBE2EB]"
              }`}
            >
              <Users size={16} /> No asociado (tercero)
            </button>
            <button
              onClick={() => setTipoCliente("gobierno")}
              className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-lg text-sm font-bold border transition-colors ${
                tipoCliente === "gobierno" ? "bg-[#1F6DD8] text-white border-[#1F6DD8]" : "bg-white text-[#535E6F] border-[#DBE2EB]"
              }`}
            >
              <Landmark size={16} /> Instituciones Gubernamentales
            </button>
          </div>
        </div>

        {token && (
          <div className="bg-white rounded-xl border border-[#DBE2EB] p-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-bold uppercase tracking-wide text-[#535E6F]">Artículos del catálogo</p>
              <p className="text-[11px] text-[#68758A]">
                Busca y escoge productos del catálogo para añadirlos a esta cotización
                {permitirBordados ? ", incluidos los de bordados." : "."}
              </p>
            </div>
            <button
              onClick={() => setBuscador(true)}
              className="flex items-center gap-2 bg-[#1F6DD8] hover:bg-[#0054BD] transition-colors px-4 py-2.5 rounded-full text-sm font-bold text-white"
            >
              <Plus size={16} /> Buscar en catálogo
            </button>
            <ProductoPicker
              open={buscador}
              onOpenChange={setBuscador}
              token={token}
              permitirBordados={permitirBordados}
              onElegir={addDesdeCatalogo}
            />
          </div>
        )}

        <ListaProveedoresCard onAgregar={addDesdeListaProveedores} />

        {esGobierno(tipoCliente) && (
          <GobiernoSeccion
            vista={vista}
            productos={productos}
            cliente={cliente}
            updateCliente={updateCliente}
            updateProducto={updateProducto}
            removeProducto={removeProducto}
            addProducto={addProducto}
            finalizando={finalizando}
            etiquetaFinalizar={etiquetaFinalizar}
            onEnlaceGenerado={() => guardarCotizacionActiva(true)}
            onFinalizar={onFinalizar ? () => onFinalizar({ tipoCliente, cliente, productos }) : undefined}
          />
        )}

        {!esGobierno(tipoCliente) && vista === "asesor" && (

          <>
            <div className="bg-white rounded-xl border border-[#DBE2EB] p-4">
              <p className="text-xs font-bold uppercase tracking-wide text-[#535E6F] mb-2 flex items-center gap-1.5">
                <User size={14} /> Datos del cliente
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <ClienteField label="Nombre completo" value={cliente.nombre} onChange={(v) => updateCliente("nombre", v)} />
                <ClienteField label="Cédula" value={cliente.cedula} onChange={(v) => updateCliente("cedula", v)} />
                <ClienteField label="Teléfono (WhatsApp)" value={cliente.telefono} onChange={(v) => updateCliente("telefono", v)} placeholder="6xxx-xxxx" inputMode="tel" />
                <ClienteField label="Correo electrónico" value={cliente.correo} onChange={(v) => updateCliente("correo", v)} inputMode="email" />
              </div>
              <p className="text-[10px] text-[#8793A5] mt-2">
                Si escribes el teléfono, el botón de WhatsApp abrirá directamente el chat de ese cliente.
              </p>
            </div>

            <div className="space-y-4">

              {productos.map((p, idx) => (
                <ProductoForm
                  key={p.id}
                  producto={p}
                  index={idx}
                  tipoCliente={tipoCliente}
                  calc={calculados[idx].calc}
                  onChange={updateProducto}
                  onRemove={removeProducto}
                  canRemove={productos.length > 1}
                />
              ))}
              <button
                onClick={addProducto}
                className="w-full flex items-center justify-center gap-2 py-3 rounded-xl border-2 border-dashed border-[#B6C2D4] text-[#535E6F] hover:border-[#1F6DD8] hover:text-[#1F6DD8] transition-colors text-sm font-bold"
              >
                <Plus size={18} /> Agregar otro producto
              </button>
            </div>

            <div className="bg-[#002362] text-[#F4F9FF] rounded-xl p-5">
              <p className="text-xs uppercase tracking-wide text-[#B0C6E5] font-bold mb-3">
                Total cotización ({productos.length} producto{productos.length > 1 ? "s" : ""})
              </p>
              <div className="grid grid-cols-2 gap-4 mb-4">
                <div>
                  <p className="text-[11px] text-[#B0C6E5]">Precio de contado</p>
                  <p className="text-lg font-bold">{fmt(totales.precioContado)}</p>
                </div>
                <div>
                  <p className="text-[11px] text-[#B0C6E5]">Contado con descuento aplicado</p>
                  <p className="text-lg font-bold">{fmt(contadoTotal)}</p>
                </div>
              </div>

              <p className="text-[11px] text-[#B0C6E5] mb-2">
                Plan de cuotas — precio de crédito:{" "}
                <span className="font-bold text-[#F4F9FF]">{fmt(creditoTotal)}</span>
              </p>

              {totales.planTotal.length === 0 && (
                <p className="text-[11px] text-[#F4F9FF] mb-2">
                  {totales.soloContado
                    ? "Monto menor a B/. 30.00: solo precio de contado."
                    : "Sin plazos válidos: la letra quincenal mínima es B/. 10.00."}
                </p>
              )}
              <div className="grid grid-cols-4 gap-2">
                {totales.planTotal.map((row) => (
                  <div key={row.meses} className="bg-[#003581] rounded-lg px-2 py-2 text-center">
                    <p className="text-[10px] text-[#B0C6E5]">{row.meses} meses</p>
                    <p className="text-sm font-bold">{fmt(row.cuotaMensual)}</p>
                    <p className="text-[10px] text-[#B0C6E5]">{fmt(row.letraQuincenal)} quinc.</p>
                  </div>
                ))}
              </div>

              {esAsociado(tipoCliente) && (
                <div className="mt-3 rounded-xl overflow-hidden border-2 border-[#1F6DD8]">
                  <div className="bg-[#1F6DD8] text-white px-3 py-1.5 text-center">
                    <p className="text-[10px] uppercase tracking-widest font-bold">{tipoCliente === "colaborador" ? "¡Promoción para colaboradores GBD!" : "¡Promoción para asociados!"}</p>
                    <p className="text-sm font-bold">{totales.mesesPromo} meses a precio de contado</p>
                  </div>
                  <div className="bg-[#E3EFFF] px-3 py-3 text-center text-[#002362]">
                    <p className="text-[10px] uppercase font-bold text-[#0C4C9E]">Precio de etiqueta</p>
                    <p className="text-xl font-bold mb-2">{fmt(totales.precioContado)}</p>
                    <div className="grid grid-cols-2 gap-2">
                      <div className="bg-white rounded-lg border border-[#BFD6F5] px-2 py-1.5">
                        <p className="text-[10px] uppercase font-bold text-[#0C4C9E]">Abono inicial</p>
                        <p className="text-sm font-bold">{fmt(totales.cuotaPromoContado)}</p>
                      </div>
                      <div className="bg-white rounded-lg border border-[#BFD6F5] px-2 py-1.5">
                        <p className="text-[10px] uppercase font-bold text-[#0C4C9E]">Quincenal</p>
                        <p className="text-sm font-bold">{fmt(totales.cuotaPromoContado / 2)}</p>
                      </div>
                    </div>
                    <p className="text-[10px] text-[#0C4C9E] mt-2">Sujeto a capacidad comprobada</p>
                  </div>
                </div>
              )}
            </div>

            <button
              onClick={() => setModalCapacidad(true)}
              className="w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-[#1F6DD8] hover:bg-[#0054BD] text-white font-bold transition-colors"
            >
              <Calculator size={18} /> Evaluar capacidad de pago
            </button>

            <EnlaceGeneradorCard
              tipoCliente={tipoCliente}
              calculados={calculados}
              modo="ver"
              cliente={cliente}
              capacidad={capacidadInfo}
              onGenerado={() => guardarCotizacionActiva(true)}
            />

            {token && !onFinalizar && (
              <div className="bg-white rounded-xl border border-[#DBE2EB] p-4">
                <p className="text-xs uppercase tracking-wide text-[#68758A] font-bold mb-1 flex items-center gap-1.5">
                  <ClipboardCheck size={14} /> Cotización activa
                </p>
                <p className="text-[11px] text-[#8793A5] mb-3">
                  Cada cotización se registra automáticamente en Solicitudes Activas al generar el enlace para el
                  cliente, para darle seguimiento y cerrarla luego como compra o como rechazo.
                </p>
                {numeroCot ? (
                  <p className="text-xs font-bold text-[#2F5D3A] bg-[#E4EEE0] rounded-lg px-3 py-2">
                    Guardada como cotización activa {numeroCot}
                  </p>
                ) : (
                  <button
                    disabled={guardandoCot}
                    onClick={() => guardarCotizacionActiva()}
                    className="w-full flex items-center justify-center gap-2 py-2.5 rounded-lg bg-[#1F6DD8] hover:bg-[#0054BD] disabled:opacity-60 text-white font-bold text-sm transition-colors"
                  >
                    <ClipboardCheck size={16} /> {guardandoCot ? "Guardando…" : "Guardar como cotización activa"}
                  </button>
                )}
              </div>
            )}

            {onFinalizar && (
              <button
                disabled={finalizando}
                onClick={() => onFinalizar({ tipoCliente, cliente, productos, capacidad: capacidadInfo })}
                className="w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-[#002362] hover:bg-[#003581] disabled:opacity-60 text-white font-bold transition-colors"
              >
                <BadgeCheck size={18} /> {finalizando ? "Guardando…" : etiquetaFinalizar}
              </button>
            )}

            <ActionBar
              tipoCliente={tipoCliente}
              calculados={calculados}
              contadoTotal={contadoTotal}
              creditoTotal={creditoTotal}
              plazoElegido={plazoElegido}
              cuota={cuotaElegida}
              planTotal={totales.planTotal}
              mostrarDescargaImagen
              cliente={cliente}
              capacidad={capacidadInfo}
              promo={esAsociado(tipoCliente) ? { precioEtiqueta: totales.precioContado, cuota3m: totales.cuotaPromoContado, meses: totales.mesesPromo } : undefined}
            />


          </>
        )}

        {!esGobierno(tipoCliente) && vista === "cliente" && (
          <>
            <VistaCliente
              calculados={calculados}
              totales={totales}
              tipoCliente={tipoCliente}
              plazoElegido={plazoElegido}
              setPlazoElegido={setPlazoElegido}
              cliente={cliente}
              capacidad={capacidadInfo}
            />
            <ActionBar
              tipoCliente={tipoCliente}
              calculados={calculados}
              contadoTotal={contadoTotal}
              creditoTotal={creditoTotal}
              plazoElegido={plazoElegido}
              cuota={cuotaElegida}
              planTotal={totales.planTotal}
              mostrarDescargaImagen
              cliente={cliente}
              capacidad={capacidadInfo}
              promo={esAsociado(tipoCliente) ? { precioEtiqueta: totales.precioContado, cuota3m: totales.cuotaPromoContado, meses: totales.mesesPromo } : undefined}
            />

          </>
        )}

      </div>

      {modalCapacidad && (
        <div className="fixed inset-0 bg-black/50 flex items-end sm:items-center justify-center z-30 p-0 sm:p-4">
          <div className="bg-white rounded-t-2xl sm:rounded-2xl w-full sm:max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-lg">Evaluar capacidad de pago</h3>
              <button onClick={() => setModalCapacidad(false)} className="text-[#68758A]">
                <X size={20} />
              </button>
            </div>
            <p className="text-xs text-[#68758A] leading-relaxed bg-[#F4F9FF] rounded-lg p-3">
              <AlertTriangle size={13} className="inline mr-1 -mt-0.5" />
              Este cálculo aplica el tope legal panameño de endeudamiento vigente. Confírmalo contra política de la
              cooperativa antes de usarlo como aprobación final.
            </p>

            <div>
              <label className="text-xs font-bold text-[#535E6F]">Ingreso mensual del cliente (B/.)</label>
              <input
                type="number"
                value={ingreso}
                onChange={(e) => setIngreso(e.target.value)}
                className="w-full mt-1 border border-[#DBE2EB] rounded-lg px-3 py-2 text-sm"
                placeholder="0.00"
              />
            </div>
            <div>
              <label className="text-xs font-bold text-[#535E6F]">Deuda mensual actual comprometida (B/.)</label>
              <input
                type="number"
                value={deudaActual}
                onChange={(e) => setDeudaActual(e.target.value)}
                className="w-full mt-1 border border-[#DBE2EB] rounded-lg px-3 py-2 text-sm"
                placeholder="0.00"
              />
            </div>
            <div>
              <label className="text-xs font-bold text-[#535E6F]">Plazo a evaluar</label>
              <select
                value={plazoElegido}
                onChange={(e) => setPlazoElegido(Number(e.target.value))}
                className="w-full mt-1 border border-[#DBE2EB] rounded-lg px-3 py-2 text-sm"
              >
                {(totales.planTotal.length ? totales.planTotal.map((r) => r.meses) : [...PLAZOS]).map((m) => (
                  <option key={m} value={m}>
                    {m} meses
                  </option>
                ))}
              </select>
            </div>

            <div className="rounded-lg p-3 bg-[#F4F9FF] space-y-1 text-sm">
              <div className="flex justify-between">
                <span className="text-[#535E6F]">Tope legal</span>
                <span className="font-bold">{fmt((Number(ingreso) || 0) * capacidad.tope)}</span>
              </div>

              <div className="flex justify-between">
                <span className="text-[#535E6F]">Disponible tras deuda actual</span>
                <span className="font-bold">{fmt(capacidad.limiteCuota)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#535E6F]">Cuota propuesta ({plazoElegido} meses)</span>
                <span className="font-bold">{fmt(capacidad.cuotaProp)}</span>
              </div>
            </div>

            <div
              className={`rounded-lg p-3 text-center font-bold text-sm ${
                capacidad.aprueba ? "bg-[#E4EEE0] text-[#2F5D3A]" : "bg-[#F5E1DA] text-[#9C4A2E]"
              }`}
            >
              {ingreso === ""
                ? "Ingresa el ingreso mensual para evaluar"
                : capacidad.aprueba
                ? "Dentro del límite de capacidad"
                : "Excede el límite legal de endeudamiento"}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ClienteField({
  label,
  value,
  onChange,
  placeholder,
  inputMode,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  inputMode?: "text" | "tel" | "email";
}) {
  return (
    <div>
      <label className="text-[10px] uppercase tracking-wide text-[#68758A] font-bold">{label}</label>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        inputMode={inputMode}
        className="w-full mt-0.5 border border-[#DBE2EB] rounded-lg px-2.5 py-1.5 text-sm focus:outline-none focus:border-[#1F6DD8]"
      />
    </div>
  );
}

