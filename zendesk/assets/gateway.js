export function createGateway(client, hostname) {
  const host = String(hostname ?? "").toLowerCase();
  if (!/^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.[a-z]{2,}$/.test(host) || host.includes("..")) throw new Error("Invalid gateway hostname");
  return {
    request(path, method = "GET", body) {
      if (!path.startsWith("/sidebar/")) throw new Error("Invalid sidebar route");
      return client.request({ url: `https://${host}${path}`, type: method, dataType: "json", cors: false, secure: true,
        headers: { "Content-Type": "application/json", "X-Sarj-Sidebar-Key": "{{setting.sidebar_key}}" },
        ...(body === undefined ? {} : { data: JSON.stringify(body) }), timeout: 10_000 });
    },
  };
}
export function callbackReference(storage, key, randomUUID) {
  let value = storage.getItem(key);
  if (!value || !/^[A-Za-z0-9:_.-]{1,128}$/.test(value)) { value = randomUUID(); storage.setItem(key, value); }
  return value;
}
