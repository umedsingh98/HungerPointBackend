import express from 'express';
import { login, signup, getProfile, updateProfile, getOrderHistory } from '../controllers/userController.js';
import authMiddleware from '../middlewares/auth.js';

const userRouter = express.Router();

userRouter.post("/login", login);
userRouter.post("/signup", signup);
userRouter.get("/profile", authMiddleware, getProfile);
userRouter.put("/profile", authMiddleware, updateProfile);
userRouter.get("/orders/history", authMiddleware, getOrderHistory);

export default userRouter;
