const app = require("../server");

module.exports = (req, res) => {
  const route = typeof req.query.path === "string" ? req.query.path : "";
  if (!route) {
    res.statusCode = 404;
    res.end("Not found");
    return;
  }
  const query = new URL(req.url, "http://localhost").searchParams;
  query.delete("path");
  const rest = query.toString();
  req.url = `/api/${route}${rest ? `?${rest}` : ""}`;
  return app(req, res);
};
