import express from 'express';
import authMiddleware from '../middlewares/auth.js';
import { placeOrder, getAllOrders, updateOrderStatus, getOrderById, cancelOrder, getAnalytics } from '../controllers/orderController.js';
import adminAuthMiddleware from '../middlewares/adminAuth.js';

const orderRouter = express.Router();

orderRouter.post('/place', authMiddleware, placeOrder);
orderRouter.get('/list', authMiddleware, adminAuthMiddleware, getAllOrders);
orderRouter.post('/status', authMiddleware, adminAuthMiddleware, updateOrderStatus);
orderRouter.post('/:orderId/cancel', authMiddleware, cancelOrder);
orderRouter.get('/analytics', authMiddleware, adminAuthMiddleware, getAnalytics);
orderRouter.get('/:orderId', authMiddleware, getOrderById);

export default orderRouter;