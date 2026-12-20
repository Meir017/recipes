type PageKind = "recipe" | "index";

export function validateBrowserBoundary(
  html: string,
  kind: PageKind,
  slug: string,
) {
  const scripts: { type: string; id: string | null; text: string }[] = [];
  const fail = (message: string): never => {
    throw new Error(`${slug}: ${message}`);
  };
  new HTMLRewriter()
    .on("*", {
      element(element) {
        for (const [name, value] of element.attributes) {
          if (/^on/i.test(name))
            fail(`inline event handlers are not allowed (${name})`);
          if (name === "href" && /^\s*javascript:/i.test(value))
            fail("javascript: links are not allowed");
        }
        if (
          element.tagName === "astro-island" ||
          (element.tagName === "script" && element.hasAttribute("src")) ||
          (element.tagName === "link" &&
            (element.getAttribute("rel") ?? "")
              .toLowerCase()
              .split(/\s+/)
              .includes("stylesheet"))
        )
          fail("output must remain standalone HTML");
      },
    })
    .on("script", {
      element(element) {
        scripts.push({
          type: (element.getAttribute("type") ?? "").trim().toLowerCase(),
          id: element.getAttribute("id"),
          text: "",
        });
      },
      text(chunk) {
        const script = scripts.at(-1);
        if (script) script.text += chunk.text;
      },
    })
    .transform(html);
  const data = scripts.filter((script) => script.type === "application/json");
  if (data.length !== 1 || data[0]?.id !== `${kind}-data`)
    fail(`expected exactly one ${kind}-data JSON block`);
  const executable = scripts.filter(
    (script) => script.type !== "application/json",
  );
  if (
    executable.some(
      (script) => !["", "text/javascript", "module"].includes(script.type),
    )
  )
    fail("unsupported executable script type");
  if (executable.length > (kind === "recipe" ? 5 : 4))
    fail("executable script count exceeds the browser budget");
  const bytes = executable.reduce(
    (total, script) => total + Buffer.byteLength(script.text, "utf8"),
    0,
  );
  if (bytes > (kind === "recipe" ? 4785 : 5947))
    fail("executable script bytes exceed the browser budget");
  if (
    executable.some(
      (script) =>
        script.text.includes(`${kind}-data`) || /JSON\.parse/.test(script.text),
    )
  )
    fail(`${kind} scripts must not read ${kind}-data or parse JSON`);
}
