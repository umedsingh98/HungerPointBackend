import express from 'express';
import cors from 'cors';
import { connectDB } from './config/db.js';
import foodRouter from './routes/foodRoute.js';
import userRouter from './routes/userRoute.js';
import 'dotenv/config'
import cartRouter from './routes/cartRoute.js';
import orderRouter from './routes/orderRoute.js';
import contactRouter from './routes/contactRoute.js';
import assistantRouter from './routes/assistantRoute.js';
import { stripeWebhook } from './controllers/orderController.js';

//app config
const app = express();
const port = process.env.PORT || 4001;

// Stripe validates the exact raw body when verifying webhook signatures.
app.post("/api/order/webhook", express.raw({ type: "application/json" }), stripeWebhook);

//middlewares
app.use(express.json());
app.use(cors({
    origin: process.env.FRONTEND_URL ? [process.env.FRONTEND_URL] : true,
    credentials: true
}));

//API endpoints
app.use("/api/food", foodRouter);
app.use("/images", express.static('uploads'));
app.use("/api/user", userRouter); //to show image on /images route
app.use("/api/cart", cartRouter);
app.use("/api/order", orderRouter);
app.use("/api/contact", contactRouter);
app.use("/api/assistant", assistantRouter);
app.get("/", (req, res) => {
    res.send(`HungerPoint Server is running on port ${port}`);
});
app.get("/api/health", (req, res) => {
    res.json({ success: true, status: "healthy" });
});


const startServer = async () => {
    try {
        await connectDB();
        app.listen(port, () => {
            console.log(`Server is running on port ${port}`);
        });
    } catch (error) {
        console.error("Failed to connect to MongoDB:", error);
        process.exit(1);
    }
};

startServer();
