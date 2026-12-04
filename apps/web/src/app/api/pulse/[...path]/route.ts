import { NextRequest } from "next/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const hopByHopHeaders = [
  "connection",
  "content-encoding",
  "content-length",
  "keep-alive",
  "transfer-encoding",
  "upgrade",
  "host",
];

async function proxy(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> },
) {
  const apiOrigin = process.env.PULSE_API_URL ?? process.env.NEXT_PUBLIC_API_URL;
  if (!apiOrigin) {
    return Response.json({ message: "Analytics API URL is not configured" }, { status: 500 });
  }

  let destination: URL;
  try {
    destination = new URL(apiOrigin);
    if (destination.protocol !== "https:" && destination.protocol !== "http:") {
      throw new Error("Unsupported API URL protocol");
    }
  } catch {
    return Response.json({ message: "Analytics API URL is invalid" }, { status: 500 });
  }

  const { path } = await context.params;
  const target = new URL(path.map(encodeURIComponent).join("/"), `${destination.origin}/`);
  target.search = request.nextUrl.search;

  const headers = new Headers(request.headers);
  for (const header of hopByHopHeaders) headers.delete(header);
  headers.delete("x-forwarded-host");
  headers.delete("x-forwarded-port");
  headers.delete("x-forwarded-proto");

  const hasBody = request.method !== "GET" && request.method !== "HEAD";
  const upstream = await fetch(target, {
    method: request.method,
    headers,
    body: hasBody ? await request.arrayBuffer() : undefined,
    cache: "no-store",
    redirect: "manual",
  });
  const responseHeaders = new Headers(upstream.headers);
  for (const header of hopByHopHeaders) responseHeaders.delete(header);
  return new Response(upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: responseHeaders,
  });
}

export const GET = proxy;
export const POST = proxy;
export const PUT = proxy;
export const PATCH = proxy;
export const DELETE = proxy;
