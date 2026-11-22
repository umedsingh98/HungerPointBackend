import express from "express";
import { addFood, listFood, removeFood, updateFood } from "../controllers/foodController.js";
import multer from "multer";
import authMiddleware from "../middlewares/auth.js";
import adminAuthMiddleware from "../middlewares/adminAuth.js";

const foodRouter = express.Router();

//Image storage Engine
const storage = multer.diskStorage({
    destination: "uploads",
    filename: (req,file,cb) => {
        return cb(null, `${Date.now()} ${file.originalname}`)
    }
});

const upload = multer({storage: storage})

foodRouter.post("/add", authMiddleware, adminAuthMiddleware, upload.single("image"), addFood);
foodRouter.get("/list", listFood);
foodRouter.post("/remove", authMiddleware, adminAuthMiddleware, removeFood);
foodRouter.put("/update", authMiddleware, adminAuthMiddleware, updateFood);

export default foodRouter;