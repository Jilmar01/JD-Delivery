import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";

const UUID = /^[\da-f]{8}-[\da-f]{4}-[1-8][\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i;
const traceStorage = new AsyncLocalStorage();

export const traceContext = (req, res, next) => {
  const incomingId = req.get("X-Trace-ID");
  req.traceId = incomingId && UUID.test(incomingId)
    ? incomingId
    : randomUUID();

  res.setHeader("X-Trace-ID", req.traceId);
  return traceStorage.run(req.traceId, next);
};

export const getTraceId = () => traceStorage.getStore();
