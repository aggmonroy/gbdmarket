import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";

// Use the same public credentials as the browser; never a privileged client.
const fileEnv: Record<string, string> = {};
for (const line of readFileSync(".env", "utf8").split("\n")) {
  const match = line.match(/^\s*(VITE_SUPABASE_URL|VITE_SUPABASE_PUBLISHABLE_KEY)\s*=\s*"?([^"\n]*)"?\s*$/);
  const name = match?.[1];
  const value = match?.[2];
  if (name && value) fileEnv[name] = value;
}
const url = process.env['VITE_SUPABASE_URL'] ?? fileEnv['VITE_SUPABASE_URL'];
const key = process.env['VITE_SUPABASE_PUBLISHABLE_KEY'] ?? fileEnv['VITE_SUPABASE_PUBLISHABLE_KEY'];
if (!url || !key) throw new Error("Public test configuration is missing");
const publicKey = key;
const client = createClient(url, publicKey, {
  auth: { persistSession: false, autoRefreshToken: false },
  global: {
    fetch: (input, init) => {
      const headers = new Headers(init?.headers);
      if (publicKey.startsWith("sb_") && headers.get("Authorization") === `Bearer ${publicKey}`) {
        headers.delete("Authorization");
      }
      headers.set("apikey", publicKey);
      return fetch(input, { ...init, headers });
    },
  },
});

async function rejectQuote(overrides: Record<string, unknown>) {
  const { error } = await client.from("cotizaciones").insert({
    id: randomUUID(),
    tipo_cliente: "asociado",
    modo: "ver",
    productos: [{ nombre: "Security validation probe" }],
    ...overrides,
  });
  expect(error?.code).toBe("42501");
}

describe("Selected public access restrictions", () => {
  it("gallery hides inactive rows while retaining public active reads", async () => {
    const active = await client.from("home_gallery_pool").select("id,is_active").eq("is_active", true);
    expect(active.error).toBeNull();
    expect(active.data?.every((row) => row.is_active === true)).toBe(true);
    const inactive = await client.from("home_gallery_pool").select("id").eq("is_active", false);
    expect(inactive.error).toBeNull();
    expect(inactive.data).toEqual([]);
  });

  it("settings expose only published branding, SEO and contact values", async () => {
    const { data, error } = await client.from("site_settings").select("key,value");
    expect(error).toBeNull();
    expect(data?.some((row) => row.key === "branding")).toBe(true);
    expect(data?.some((row) => row.key === "seo")).toBe(true);
    expect(data?.every((row) => ["branding", "seo", "contact"].includes(row.key))).toBe(true);
  });

  it("settings reject anonymous access to draft columns", async () => {
    const { error } = await client.from("site_settings").select("draft_value,has_draft");
    expect(error?.code).toBe("42501");
  });

  it("quotes reject unknown customer types", () => rejectQuote({ tipo_cliente: "admin" }));
  it("quotes reject unknown link modes", () => rejectQuote({ modo: "editar" }));
  it("quotes reject empty product lists", () => rejectQuote({ productos: [] }));
  it("quotes reject non-array product payloads", () => rejectQuote({ productos: {} }));
  it("quotes reject more than 100 products", () => rejectQuote({ productos: Array.from({ length: 101 }, () => ({ nombre: "Artículo" })) }));
  it("quotes reject products without a name", () => rejectQuote({ productos: [{}] }));
  it("quotes reject product names over 200 characters", () => rejectQuote({ productos: [{ nombre: "x".repeat(201) }] }));
  it("quotes reject product payloads exceeding 500000 bytes", () => rejectQuote({ productos: [{ nombre: "Artículo", descripcion: "x".repeat(500001) }] }));
  it("quotes reject client values that are not objects", () => rejectQuote({ cliente: [] }));
  it("quotes reject client objects exceeding 20000 bytes", () => rejectQuote({ cliente: { nombre: "x".repeat(20001) } }));
  it("quotes reject capacity values that are not objects", () => rejectQuote({ capacidad: [] }));
  it("quotes reject capacity objects exceeding 10000 bytes", () => rejectQuote({ capacidad: { detalle: "x".repeat(10001) } }));
});