// API del panel de Monitoreo (solo ADMIN):
//   GET /api/monitoring/health                      estado de cada servicio
//   GET /api/monitoring/stats?minutes=60            estadísticas de logs del periodo
//   GET /api/monitoring/logs?service=&level=&q=&minutes=&limit=   logs filtrados
//   GET /api/monitoring/logs/histogram?service=&level=&q=&minutes=  logs filtrados por intervalo
import { Router } from 'express';
import jwt from 'jsonwebtoken';

import { consultarLogs, calcularEstadisticas, histogramaLogs } from '../monitoring/log-queries.js';

export const createMonitoringRoutes = ({ env, logStore, healthService }) => {
  const router = Router();

  router.use((req, res, next) => {
    const authorization = req.headers.authorization || '';
    const token = authorization.startsWith('Bearer ') ? authorization.slice(7) : null;
    if (!token) {
      return res.status(401).json({ success: false, message: 'Token requerido.' });
    }

    try {
      const decoded = jwt.verify(token, env.jwtSecret);
      if (decoded.role !== 'ADMIN') {
        return res.status(403).json({ success: false, message: 'Solo el administrador puede ver el monitoreo.' });
      }
      return next();
    } catch {
      return res.status(401).json({ success: false, message: 'Token no válido.' });
    }
  });

  router.get('/health', async (req, res) => {
    res.json({ success: true, data: await healthService.estado() });
  });

  router.get('/stats', (req, res) => {
    res.json({
      success: true,
      data: calcularEstadisticas(logStore.entradas(), logStore.servicios(), req.query)
    });
  });

  router.get('/logs/histogram', (req, res) => {
    res.json({
      success: true,
      data: histogramaLogs(logStore.entradas(), req.query)
    });
  });

  router.get('/logs', (req, res) => {
    res.json({
      success: true,
      data: consultarLogs(logStore.entradas(), req.query)
    });
  });

  return router;
};
