const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { Readable } = require("node:stream");

const ROOT = __dirname;
const PORT = Number(process.env.PORT) || 3000;
const DATA_PARTS = Array.from({ length: 6 }, (_, index) =>
  path.join(ROOT, "Build", `WebGL-Release.data${String(index).padStart(2, "0")}`),
);
const DATA_URL = "/Build/WebGL-Release.data.unityweb";
const MIME_TYPES = {
  ".css": "text/css; charset=utf-8",
  ".csv": "text/csv; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".ico": "image/x-icon",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
};

async function* streamDataParts() {
  for (const file of DATA_PARTS) {
    for await (const chunk of fs.createReadStream(file)) {
      yield chunk;
    }
  }
}

async function serveMergedData(req, res) {
  const stats = await Promise.all(DATA_PARTS.map((file) => fs.promises.stat(file)));
  const contentLength = stats.reduce((total, file) => total + file.size, 0);

  res.writeHead(200, {
    "content-type": "application/octet-stream",
    "content-length": contentLength,
    "cache-control": "public, max-age=3600",
  });

  if (req.method === "HEAD") {
    res.end();
    return;
  }

  const stream = Readable.from(streamDataParts());
  stream.on("error", (error) => {
    console.error("Failed to stream Unity data:", error);
    res.destroy(error);
  });
  stream.pipe(res);
}

const server = http.createServer(async (req, res) => {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
  } catch {
    res.writeHead(400).end("Bad request");
    return;
  }

  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405, { allow: "GET, HEAD" }).end("Method not allowed");
    return;
  }

  if (pathname === DATA_URL) {
    try {
      await serveMergedData(req, res);
    } catch (error) {
      console.error("Failed to read Unity data parts:", error);
      if (!res.headersSent) res.writeHead(500).end("Unity data files are unavailable");
      else res.destroy(error);
    }
    return;
  }

  const relativePath = pathname === "/" ? "index.html" : pathname.slice(1);
  const filePath = path.resolve(ROOT, relativePath);
  if (filePath !== ROOT && !filePath.startsWith(ROOT + path.sep)) {
    res.writeHead(403).end("Forbidden");
    return;
  }

  fs.stat(filePath, (error, stats) => {
    if (error || !stats.isFile()) {
      res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
      res.end("Not found");
      return;
    }

    res.writeHead(200, {
      "content-type": MIME_TYPES[path.extname(filePath)] || "application/octet-stream",
      "content-length": stats.size,
      "cache-control": "public, max-age=3600",
    });

    if (req.method === "HEAD") {
      res.end();
      return;
    }

    const stream = fs.createReadStream(filePath);
    stream.on("error", (streamError) => {
      console.error("Failed to serve file:", streamError);
      res.destroy(streamError);
    });
    stream.pipe(res);
  });
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`PTTR WebGL server listening on port ${PORT}`);
});
