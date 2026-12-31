// Loaded into the E2E server that has signing in on (playwright.config.ts):
// stands in for Google's token endpoint. The "code" is the claims themselves,
// as signIn.spec.ts wrote them; any other request goes out as usual.
const realFetch = globalThis.fetch;
const part = (data) => Buffer.from(JSON.stringify(data)).toString("base64url");

globalThis.fetch = async (input, init) => {
  if (String(input) !== "https://oauth2.googleapis.com/token") {
    return realFetch(input, init);
  }
  const claims = JSON.parse(
    Buffer.from(init.body.get("code"), "base64url").toString(),
  );
  const payload = {
    iss: "https://accounts.google.com",
    aud: init.body.get("client_id"),
    exp: Math.floor(Date.now() / 1000) + 3600,
    ...claims,
  };
  return Response.json({
    id_token: `${part({ alg: "RS256" })}.${part(payload)}.sig`,
  });
};
