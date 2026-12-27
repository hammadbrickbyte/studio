import { check } from "./store.js";
export function draftRoutes(app, s) {
  const { all, one, run } = s;
  app.get("/api/drafts", (_, res) =>
    res.json(all("SELECT id,title,updated FROM drafts ORDER BY updated DESC")),
  );
  app.get("/api/drafts/:id", (req, res) => {
    const value = one("SELECT * FROM drafts WHERE id=?", req.params.id);
    check(value, "Draft not found", 404);
    res.json({
      ...value,
      history: all(
        "SELECT * FROM versions WHERE draft=? ORDER BY id DESC",
        value.id,
      ),
    });
  });
  app.post("/api/drafts", (req, res) => res.json(s.save(req.body)));
  app.put("/api/drafts/:id", (req, res) =>
    res.json(s.save(req.body, req.params.id)),
  );
  app.delete("/api/drafts/:id", (req, res) => {
    run("DELETE FROM drafts WHERE id=?", req.params.id);
    res.json({});
  });
}
