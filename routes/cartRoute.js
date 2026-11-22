import express from 'express';
import { addToCart, getCart, removeFromCart, removeCartLine, mergeCart, clearCart } from '../controllers/cartController.js';
import authMiddleware from '../middlewares/auth.js';

const cartRouter = express.Router();

cartRouter.post("/add",authMiddleware, addToCart);
cartRouter.post("/remove",authMiddleware, removeFromCart);
cartRouter.post("/remove-line",authMiddleware, removeCartLine);
cartRouter.post("/merge",authMiddleware, mergeCart);
cartRouter.post("/get",authMiddleware, getCart);
cartRouter.post("/clear",authMiddleware, clearCart);

export default cartRouter;