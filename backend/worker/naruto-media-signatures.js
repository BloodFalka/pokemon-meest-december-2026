export const narutoImagePath = /^\/photos\/naruto\/kayou-cn\/(?:[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}|products\/[a-z\d-]{1,90}-[a-f\d]{12})\.webp$/;
export const narutoImageLifetime = 1800;
const narutoMediaEncoder = new TextEncoder();

export function narutoMediaKey(secret, usage) {
  return crypto.subtle.importKey('raw', narutoMediaEncoder.encode(secret), {name: 'HMAC', hash: 'SHA-256'}, false, [usage]);
}

export const narutoMediaPayload = (path, expires) => narutoMediaEncoder.encode(path + '\n' + expires);
