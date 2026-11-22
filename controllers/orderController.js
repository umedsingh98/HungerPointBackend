import orderModel from "../models/orderModel.js";
import userModel from "../models/userModel.js";
import foodModel from "../models/foodModel.js";
import mongoose from "mongoose";

//placing user order from frontend
const placeOrder = async (req, res) => {
    try {
        const userId = req.body.userId;
        const { address } = req.body;
        if (!address || typeof address !== "object" || Array.isArray(address)) {
            return res.status(400).json({ success: false, message: "A valid address is required." });
        }

        const user = await userModel.findById(userId).select("cartData");
        if (!user) {
            return res.status(404).json({ success: false, message: "User not found." });
        }

        const cartData = user.cartData || {};
        const cartEntries = Object.entries(cartData);
        if (cartEntries.length === 0) {
            return res.status(400).json({ success: false, message: "No items in order." });
        }
        if (cartEntries.some(([id, quantity]) =>
            !mongoose.Types.ObjectId.isValid(id) ||
            !Number.isInteger(Number(quantity)) ||
            Number(quantity) <= 0
        )) {
            return res.status(400).json({ success: false, message: "Cart contains invalid items." });
        }

        const foods = await foodModel.find({
            _id: { $in: cartEntries.map(([id]) => id) }
        }).lean();
        if (foods.length !== cartEntries.length) {
            return res.status(400).json({ success: false, message: "Cart contains unavailable food items." });
        }

        const quantities = new Map(cartEntries.map(([id, quantity]) => [id, Number(quantity)]));
        const items = foods.map((food) => ({
            ...food,
            quantity: quantities.get(food._id.toString())
        }));
        const subtotal = items.reduce((total, item) => total + item.price * item.quantity, 0);
        const deliveryFee = subtotal >= 500 ? 0 : 30;
        const discount = req.body.promoCode === "HUNGER10" ? Math.round(subtotal * 0.1) : 0;
        const amount = subtotal + deliveryFee - discount;
        const paymentMethod = req.body.paymentMethod === "card" ? "card" : "cod";
        const cardNumber = String(req.body.cardNumber || "").replace(/\s/g, "");

        if (paymentMethod === "card" && cardNumber) {
            if (cardNumber.startsWith("400000")) {
                return res.status(402).json({
                    success: false,
                    message: "Payment declined. Please try another card.",
                    reason: "card_declined"
                });
            }
        }

        const order = new orderModel({
            userId,
            items,
            amount,
            address,
            status: 'Food Processing',
            paymentMethod,
            payment: paymentMethod === "card" ? Boolean(cardNumber) : false
        });
        await order.save();
        await userModel.findByIdAndUpdate(userId, { cartData: {} });
        res.json({ success: true, message: "Order placed successfully!", order });
    } catch (error) {
        console.error(error);
        res.status(500).json({ success: false, message: "Unable to place order." });
    }
}

const getAllOrders = async (req, res) => {
    try {
        const orders = await orderModel.find({}).sort({ date: -1 });
        res.json({ success: true, orders });
    } catch (error) {
        console.error(error);
        res.status(500).json({ success: false, message: "Unable to fetch orders." });
    }
};

const updateOrderStatus = async (req, res) => {
    try {
        const allowed = ["Food Processing", "Confirmed", "Preparing", "Out for Delivery", "Delivered", "Cancelled"];
        const { orderId, status } = req.body;
        if (!allowed.includes(status)) {
            return res.status(400).json({ success: false, message: "Invalid order status." });
        }
        const order = await orderModel.findByIdAndUpdate(orderId, { status }, { new: true });
        if (!order) return res.status(404).json({ success: false, message: "Order not found." });
        res.json({ success: true, order });
    } catch (error) {
        console.error(error);
        res.status(500).json({ success: false, message: "Unable to update order." });
    }
};

const getAnalytics = async (req, res) => {
    try {
        const orders = await orderModel.find({}).lean();
        const revenue = orders
            .filter(order => order.status !== "Cancelled")
            .reduce((total, order) => total + Number(order.amount || 0), 0);
        const customers = new Set(orders.map(order => order.userId)).size;
        const activeOrders = orders.filter(order => !["Delivered", "Cancelled"].includes(order.status)).length;
        const deliveredOrders = orders.filter(order => order.status === "Delivered").length;
        const foodCounts = {};
        orders.forEach(order => {
            (order.items || []).forEach(item => {
                const name = item.name || "Unknown";
                foodCounts[name] = (foodCounts[name] || 0) + Number(item.quantity || 1);
            });
        });
        const topFoods = Object.entries(foodCounts)
            .sort((a, b) => b[1] - a[1])
            .slice(0, 5)
            .map(([name, count]) => ({ name, count }));
        res.json({
            success: true,
            analytics: { revenue, customers, activeOrders, deliveredOrders, totalOrders: orders.length, topFoods }
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({ success: false, message: "Unable to load analytics." });
    }
};

export { placeOrder, getAllOrders, updateOrderStatus, getAnalytics };