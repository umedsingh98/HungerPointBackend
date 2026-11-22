import userModel from "../models/userModel.js";
import foodModel from "../models/foodModel.js";
import mongoose from "mongoose";


const addToCart = async (req, res) => {
    try {
        const { itemId, userId } = req.body;
        if (!mongoose.Types.ObjectId.isValid(itemId)) {
            return res.status(400).json({success: false, message: "Invalid food item."});
        }

        const food = await foodModel.findById(itemId).select("_id");
        if (!food) {
            return res.status(404).json({success: false, message: "Food item not found."});
        }
        const userData = await userModel.findById(userId);
        if (!userData) {
            return res.status(404).json({success: false, message: "User not found."});
        }

        const cartData = {...(userData.cartData || {})};
        const cartItemId = food._id.toString();
        cartData[cartItemId] = (Number(cartData[cartItemId]) || 0) + 1;
        await userModel.findByIdAndUpdate(userId, {cartData});
        res.json({success: true, message: 'Item added to cart successfully'});
    } catch (error) {
        console.error(error);
        res.status(500).json({success: false, message: 'Item not added to cart'});
    }
}


const removeFromCart = async (req, res) => {
    try {
        const { itemId, userId } = req.body;
        if (!mongoose.Types.ObjectId.isValid(itemId)) {
            return res.status(400).json({success: false, message: "Invalid food item."});
        }
        const userData = await userModel.findById(userId);
        if (!userData) {
            return res.status(404).json({success: false, message: "User not found."});
        }

        const cartData = {...(userData.cartData || {})};
        const cartItemId = new mongoose.Types.ObjectId(itemId).toString();
        const quantity = Number(cartData[cartItemId]);
        if (quantity > 1) {
            cartData[cartItemId] = quantity - 1;
        } else {
            delete cartData[cartItemId];
        }
        await userModel.findByIdAndUpdate(userId, {cartData});
        res.json({success: true, message: "Removed from cart"});
                
    } catch (error) {
       console.error(error);
       res.status(500).json({success: false, message: "Failed to remove from cart"});        
    }
}

const getCart = async (req, res) => {
    try {
        const userData = await userModel.findById(req.body.userId);
        if (!userData) {
            return res.status(404).json({success: false, message: "User not found."});
        }
        res.json({success: true, message: "Cart data", data: userData.cartData || {}});
    } catch (error) {
        console.error(error);
        res.status(500).json({success: false, message: "Failed to get cart data"});
    }
    
}

const clearCart = async (req, res) => {
    try {
        await userModel.findByIdAndUpdate(req.body.userId, { cartData: {} });
        res.json({ success: true, data: {} });
    } catch (error) {
        console.error(error);
        res.status(500).json({ success: false, message: "Failed to clear cart." });
    }
};


export { addToCart, getCart, removeFromCart, clearCart };