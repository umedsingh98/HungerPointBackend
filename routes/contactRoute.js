import express from "express";
import { createContactMessage, listContactMessages } from "../controllers/contactController.js";
import authMiddleware from "../middlewares/auth.js";
import adminAuthMiddleware from "../middlewares/adminAuth.js";

const contactRouter = express.Router();

contactRouter.post("/", createContactMessage);
contactRouter.get("/", authMiddleware, adminAuthMiddleware, listContactMessages);

export default contactRouter;
