import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { extname, join, normalize } from "node:path";

/**
 * Serves a review build on 127.0.0.1 only; the mocks answer the API inside the page. Photos come from
 * a local folder, or are plain stand-ins (`photos: null`). Nothing here ever asks Unsplash.
 */

const TYPES: Readonly<Record<string, string>> = {
  ".avif": "image/avif",
  ".css": "text/css",
  ".html": "text/html; charset=utf-8",
  ".jpg": "image/jpeg",
  ".js": "text/javascript",
  ".json": "application/json",
  ".mp4": "video/mp4",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".txt": "text/plain; charset=utf-8",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
  ".xml": "application/xml",
};
const PHOTOS = "/__unsplash/";

/** A hill in one of 360 colours, as large as the photo it stands for. */
export function standIn(photo: string): string {
  const { pathname, searchParams } = new URL(photo);
  const size = (name: string, otherwise: number) => Number(searchParams.get(name)) || otherwise;
  const [w, h] = [size("w", 960), size("h", 640)];
  const hue = [...pathname].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) % 360, 7);
  const hill = `M0 ${h * 0.7}L${w * 0.35} ${h * 0.4}L${w * 0.6} ${h * 0.65}L${w} ${h * 0.35}V${h}H0Z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="hsl(${hue} 30% 72%)"/><path d="${hill}" fill="hsl(${hue} 30% 55%)"/></svg>`;
}

export interface Site {
  readonly origin: string;
  close(): Promise<void>;
}

export async function serve(client: string, photos: string | null): Promise<Site> {
  const server: Server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    const path = normalize(decodeURIComponent(url.pathname));
    const answer = (status: number, type: string, body: string) =>
      response.writeHead(status, { "content-type": type, "cache-control": "no-cache" }).end(body);
    if (path === `${PHOTOS}stand-in`) {
      const photo = url.searchParams.get("photo");
      if (!photo) return void answer(400, "text/plain", "no photo named");
      return void answer(200, "image/svg+xml", standIn(photo));
    }
    const photo = path.startsWith(PHOTOS);
    const root = photo && photos ? photos : client;
    let file = join(root, photo && photos ? path.slice(PHOTOS.length) : path);
    let status = 200;
    if (existsSync(file) && statSync(file).isDirectory()) file = join(file, "index.html");
    if (!existsSync(file)) {
      // As `wrangler.jsonc`'s `404-page` answers: the workspace has a shell of its own.
      const workspace = path === "/app" || path.startsWith("/app/");
      file = join(client, workspace ? "app.html" : "404.html");
      status = workspace ? 200 : 404;
    }
    response.writeHead(status, {
      "content-type": TYPES[extname(file)] ?? "application/octet-stream",
      "cache-control": path.startsWith("/assets/")
        ? "public, max-age=31536000, immutable"
        : "no-cache",
    });
    createReadStream(file).pipe(response);
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const address = server.address();
  if (address === null || typeof address === "string") throw new Error("The server has no port.");
  return {
    origin: `http://127.0.0.1:${address.port}`,
    close: () =>
      new Promise((done) => {
        server.close(() => done());
        server.closeAllConnections();
      }),
  };
}
