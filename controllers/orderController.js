import orderModel from "../models/orderModel.js";
import userModel from "../models/userModel.js";
import foodModel from "../models/foodModel.js";

//placing user order from frontend
const placeOrder = async (req, res) => {
    try {
        const userId = req.body.userId;
        const { items, amount, address } = req.body;
        if (!items || !Array.isArray(items) || items.length === 0) {
            return res.json({ success: false, message: "No items in order." });
        }
        if (!amount || !address) {
            return res.json({ success: false, message: "Amount and address are required." });
        }
        // Optionally, validate items exist in foodModel
        const order = new orderModel({
            userId,
            items,
            amount,
            address,
            status: 'Food Processing',
            payment: false
        });
        await order.save();
        res.json({ success: true, message: "Order placed successfully!", order });
    } catch (error) {
        res.json({ success: false, message: error.message });
    }
}

export {placeOrder};