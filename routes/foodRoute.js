import express from "express";
import path from "path";
import { addFood, listFood, removeFood, updateFood } from "../controllers/foodController.js";
import multer from "multer";
import authMiddleware from "../middlewares/auth.js";
import adminAuthMiddleware from "../middlewares/adminAuth.js";

const foodRouter = express.Router();

//Image storage Engine
const storage = multer.diskStorage({
    destination: "uploads",
    filename: (req,file,cb) => {
        const safeOriginalName = path.basename(file.originalname).replace(/[^\w.-]/g, "_");
        return cb(null, `${Date.now()} ${safeOriginalName}`)
    }
});

const allowedImageTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
const upload = multer({
    storage,
    limits: { fileSize: 5 * 1024 * 1024 },
    fileFilter: (req, file, callback) => {
        if (!allowedImageTypes.has(file.mimetype)) {
            return callback(new Error("Only JPEG, PNG, and WebP images are allowed."));
        }
        callback(null, true);
    }
});
const uploadFoodImage = (req, res, next) => {
    upload.single("image")(req, res, (error) => {
        if (error) {
            return res.status(400).json({
                success: false,
                message: error instanceof multer.MulterError && error.code === "LIMIT_FILE_SIZE"
                    ? "Product images must be 5 MB or smaller."
                    : error.message
            });
        }
        next();
    });
};

foodRouter.post("/add", authMiddleware, adminAuthMiddleware, uploadFoodImage, addFood);
foodRouter.get("/list", listFood);
foodRouter.post("/remove", authMiddleware, adminAuthMiddleware, removeFood);
foodRouter.put("/update", authMiddleware, adminAuthMiddleware, uploadFoodImage, updateFood);

export default foodRouter;