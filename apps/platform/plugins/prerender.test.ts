import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  prerenderDocuments,
  robotsTxt,
  type Seo,
  seoTags,
  shellFiles,
  sitemapXml,
} from "./prerender.ts";

const BUILT = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <script>/* appearance */</script>
    <title>Orvix AI CRM</title>
    <script type="module" crossorigin src="/assets/index-abc.js"></script>
  </head>
  <body>
    <div id="root"></div>
  </body>
</html>
`;

const SEO: Seo = {
  title: "Acme & Co · booking assistant",
  description: 'Answers with "sources" <and> a live calendar.',
  siteUrl: "https://example.com",
  siteName: "Acme & Co",
  image: { width: 1200, height: 630, alt: "Turn every inquiry into a booking." },
};

const routeTreeSource = readFileSync(
  new URL("../src/client/routeTree.gen.ts", import.meta.url),
  "utf8",
);

/** Static full paths of the generated route tree other than `/`. */
function staticRoutePaths(): string[] {
  const block = /interface FileRoutesByFullPath \{([\s\S]*?)\}/.exec(routeTreeSource)?.[1] ?? "";
  return [...block.matchAll(/"([^"]+)":/g)]
    .map((m) => (m[1] as string).replace(/(.)\/$/, "$1"))
    .filter((p) => p !== "/" && !p.includes("$"));
}

describe("prerender documents (ADR-0017 'Revision 1.7')", () => {
  const out = prerenderDocuments(
    BUILT,
    { html: "<main><h1>Hi</h1></main>", shellPaths: ["/app", "/app/pipeline"] },
    SEO,
  );

  it("puts the render into #root of index.html and its SEO into the head", () => {
    expect(out.index).toContain('<div id="root"><main><h1>Hi</h1></main></div>');
    expect(out.index).toContain("<title>Acme &amp; Co · booking assistant</title>");
    expect(out.index).toContain('<link rel="canonical" href="https://example.com/" />');
    expect(out.index).toContain(
      '<meta property="og:image" content="https://example.com/og.png" />',
    );
    expect(out.index).not.toContain("noindex");
  });

  it("keeps exactly the one inline script (no SEO script, no JSON-LD)", () => {
    expect([...out.index.matchAll(/<script(?![^>]*\bsrc=)/g)]).toHaveLength(1);
  });

  it("writes the untouched SPA document as noindex shells and 404.html", () => {
    expect(Object.keys(out.files).sort()).toEqual([
      "404.html",
      "app.html",
      "app/pipeline.html",
      "index.html",
    ]);
    for (const file of ["404.html", "app.html", "app/pipeline.html"]) {
      expect(out.files[file]).toContain('<div id="root"></div>');
      expect(out.files[file]).toContain('<meta name="robots" content="noindex" />');
      expect(out.files[file]).toContain("<title>Orvix AI CRM</title>");
    }
  });

  it("refuses a document without an empty #root, an empty render or an odd path", () => {
    expect(() =>
      prerenderDocuments(
        BUILT.replace('<div id="root"></div>', ""),
        { html: "x", shellPaths: [] },
        SEO,
      ),
    ).toThrow(/#root|root/);
    expect(() => prerenderDocuments(BUILT, { html: "  ", shellPaths: [] }, SEO)).toThrow(
      /no markup/,
    );
    expect(() => shellFiles(["/app/"])).toThrow(/unexpected/);
    expect(() => shellFiles(["/../etc"])).toThrow(/unexpected/);
  });

  it("gives every static route of the generated route tree a shell file", () => {
    const paths = staticRoutePaths();
    expect(paths).toContain("/app");
    expect(paths).toContain("/app/pipeline");
    expect(shellFiles(paths)).toEqual(paths.map((p) => `${p.slice(1)}.html`));
  });
});

describe("SEO", () => {
  it("escapes copy in attributes", () => {
    const tags = seoTags(SEO);
    expect(tags).toContain(
      'content="Answers with &quot;sources&quot; &lt;and&gt; a live calendar."',
    );
    expect(tags).toContain('content="Acme &amp; Co"');
    expect(tags).toContain('<meta name="twitter:card" content="summary_large_image" />');
  });

  it("falls back to a summary card without an image", () => {
    const { image: _image, ...rest } = SEO;
    const tags = seoTags(rest);
    expect(tags).toContain('content="summary"');
    expect(tags).not.toContain("og:image");
  });

  it("writes robots.txt and a one-URL sitemap", () => {
    expect(robotsTxt("https://example.com")).toBe(
      "User-agent: *\nAllow: /\n\nSitemap: https://example.com/sitemap.xml\n",
    );
    expect(sitemapXml("https://example.com")).toContain("<loc>https://example.com/</loc>");
  });

  it("ships a committed 1200×630 Open Graph image of at most 200 KiB", () => {
    const file = new URL("../../../agency/assets/og.png", import.meta.url);
    expect(existsSync(file)).toBe(true);
    const png = readFileSync(file);
    expect(png.subarray(1, 4).toString("latin1")).toBe("PNG");
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
    expect(png.length).toBeLessThanOrEqual(200 * 1024);
  });
});

describe("the viewport meta (ADR-0018 U4)", () => {
  const source = readFileSync(new URL("../index.html", import.meta.url), "utf8");

  it("asks Android to resize the layout for the keyboard (iOS uses the chat sheet's fallback)", () => {
    expect(source).toContain(
      '<meta name="viewport" content="width=device-width, initial-scale=1.0, interactive-widget=resizes-content" />',
    );
  });

  it("reaches every route shell and the 404 page (they're built from index.html)", () => {
    const out = prerenderDocuments(
      source,
      { html: "<main><h1>Hi</h1></main>", shellPaths: ["/app", "/app/pipeline"] },
      SEO,
    );
    for (const [file, doc] of Object.entries(out.files)) {
      expect(doc, file).toContain("interactive-widget=resizes-content");
    }
  });
});
