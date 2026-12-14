import { logger } from "../utils/logger.js";
import * as orderService from "../services/order.service.js";
import { successResponse, errorResponse } from "../utils/response.js";

const handleError = (req, res, error, operation) => {
  const statusCode = error.status || 500;
  logger.event(statusCode < 500 ? "warn" : "error", {
    event: "order.operation.failed",
    trace_id: req.traceId,
    user_id: req.user?.id == null ? undefined : String(req.user.id),
    operation,
    phase: error.phase || (error.status ? "request_validation" : "request_processing"),
    http_status: statusCode,
    error_code: error.code || `HTTP_${statusCode}`
  });

  const msgError = error.status
    ? error.message
    : "Error interno del servidor";

  return errorResponse(res, operation, msgError, statusCode);
};

// POST /api/orders
export const createOrder = async (req, res) => {
  try {
    logger.event("info", {
      event: "order.create.started",
      trace_id: req.traceId,
      user_id: req.user?.id == null ? undefined : String(req.user.id)
    });
    const order = await orderService.createOrder(req.body, req.user, req.traceId);

    return successResponse(
      res,
      "Pedido creado correctamente",
      order,
      201
    );
  } catch (error) {
    return handleError(req, res, error, "create_order");
  }
};

// GET /api/orders
export const getAllOrders = async (req, res) => {
  try {
    const orders = await orderService.getAllOrders(req.query, req.user);

    return successResponse(
      res,
      "Pedidos consultados correctamente",
      orders,
      200,
      { total: orders.length }
    );
  } catch (error) {
    return handleError(
      req,
      res,
      error,
      "Error al consultar pedidos"
    );
  }
};

// GET /api/orders/:id
export const getOrderById = async (req, res) => {
  try {
    const order = await orderService.getOrderById(req.params.id, req.user);

    return successResponse(
      res,
      "Pedido consultado correctamente",
      order
    );
  } catch (error) {
    return handleError(req, res, error, "get_order");
  }
};

// DELETE /api/orders/:id
export const deleteOrder = async (req, res) => {
  try {
    const order = await orderService.deleteOrder(req.params.id);

    return successResponse(res, "Pedido eliminado correctamente", order);
  } catch (error) {
    return handleError(req, res, error, "delete_order");
  }
};

// PATCH /api/orders/:id/status
export const updateOrderStatus = async (req, res) => {
  try {
    const { status } = req.body;

    const order = await orderService.updateOrderStatus(
      req.params.id,
      status,
      req.user
    );

    return successResponse(
      res,
      "Estado del pedido actualizado correctamente",
      order
    );
  } catch (error) {
    return handleError(
      req,
      res,
      error,
      "Error al actualizar estado del pedido"
    );
  }
};

// GET /api/orders/:id/offers
export const getOffers = async (req, res) => {
  try {
    const orderId = Number(req.params.id);
    await orderService.getOrderById(orderId, req.user);
    const offers = await orderService.getOffers(orderId);

    return successResponse(
      res,
      "Offertas consultadas correctamente",
      offers,
      200,
      { total: offers.length }
    );
  } catch (error) {
    return handleError(
      req,
      res,
      error,
      "Error al consultar offertas de pedidos"
    );
  }
}

// GET /api/orders/:id/search-delivery
export const searchDelivery = async (req, res) => {
  const orderId = Number(req.params.id);

  try {
    const delivery = await orderService.searchDelivery(orderId);

    return successResponse(
      res,
      "Repartidor encontrado",
      delivery,
      200,
      { total: orders.delivery }
    );
  } catch (error) {
    return handleError(
      req,
      res,
      error,
      "Error al encontrar repartidor"
    );
  }
}
