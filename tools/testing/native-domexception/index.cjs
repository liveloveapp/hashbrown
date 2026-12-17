// fetch-blob imports this constructor from node-domexception. All supported Node
// versions expose it globally, so no worker-thread polyfill is necessary.
module.exports = globalThis.DOMException;
