import userModel from "../models/userModel.js";
import foodModel from "../models/foodModel.js";
import mongoose from "mongoose";


const addToCart = async (req, res) => {
    try {
        const { itemId, userId } = req.body;
        if (!mongoose.Types.ObjectId.isValid(itemId)) {
            return res.status(400).json({success: false, message: "Invalid food item."});
        }

        const food = await foodModel.findById(itemId).select("_id stock available");
        if (!food) {
            return res.status(404).json({success: false, message: "Food item not found."});
        }
        const availableStock = Number(food.stock ?? 100);
        if (food.available === false || availableStock <= 0) {
            return res.status(409).json({ success: false, message: "This food item is currently unavailable." });
        }

        const userData = await userModel.findById(userId);
        if (!userData) {
            return res.status(404).json({success: false, message: "User not found."});
        }

        const cartItemId = food._id.toString();
        const cartData = userData.cartData || {};
        const currentQuantity = Number(cartData[cartItemId]) || 0;
        if (currentQuantity >= availableStock) {
            return res.status(409).json({ success: false, message: `Only ${availableStock} item(s) are available.` });
        }

        const cartField = `cartData.${cartItemId}`;
        const userFilter = { _id: userId, [cartField]: currentQuantity };
        if (!Object.prototype.hasOwnProperty.call(cartData, cartItemId)) {
            userFilter[cartField] = { $exists: false };
        }
        const updatedUser = await userModel.findOneAndUpdate(
            userFilter,
            { $inc: { [cartField]: 1 } },
            { new: true },
        );
        if (!updatedUser) {
            return res.status(409).json({ success: false, message: "Cart changed. Please try again." });
        }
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

const removeCartLine = async (req, res) => {
    try {
        const { itemId, userId } = req.body;
        if (!mongoose.Types.ObjectId.isValid(itemId)) {
            return res.status(400).json({ success: false, message: "Invalid food item." });
        }
        const cartField = `cartData.${new mongoose.Types.ObjectId(itemId).toString()}`;
        await userModel.findByIdAndUpdate(userId, { $unset: { [cartField]: "" } });
        res.json({ success: true, message: "Item removed from cart" });
    } catch (error) {
        console.error(error);
        res.status(500).json({ success: false, message: "Failed to remove item from cart" });
    }
};

const mergeCart = async (req, res) => {
    try {
        const { userId, items } = req.body;
        if (!items || typeof items !== "object" || Array.isArray(items)) {
            return res.status(400).json({ success: false, message: "A valid cart is required." });
        }

        const user = await userModel.findById(userId);
        if (!user) return res.status(404).json({ success: false, message: "User not found." });

        const cartData = { ...(user.cartData || {}) };
        for (const [itemId, rawQuantity] of Object.entries(items)) {
            if (!mongoose.Types.ObjectId.isValid(itemId)) continue;
            const quantity = Number(rawQuantity);
            if (!Number.isInteger(quantity) || quantity <= 0) continue;

            const food = await foodModel.findById(itemId).select("stock available");
            if (!food || food.available === false) continue;
            const stock = Number(food.stock ?? 100);
            const existing = Number(cartData[itemId]) || 0;
            cartData[itemId] = Math.min(stock, existing + quantity);
        }

        await userModel.findByIdAndUpdate(userId, { cartData });
        res.json({ success: true, data: cartData });
    } catch (error) {
        console.error(error);
        res.status(500).json({ success: false, message: "Failed to merge carts" });
    }
};

export { addToCart, getCart, removeFromCart, removeCartLine, mergeCart, clearCart };