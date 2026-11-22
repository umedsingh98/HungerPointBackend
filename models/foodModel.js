import mongoose from "mongoose";

const foodSchema = new mongoose.Schema({
    name: { type: String, required: true },
    description: { type: String, required: true },
    price: { type: Number, required: true, min: 0 },
    image: { type: String, required: true },
    category: { type: String, required: true },
    stock: { type: Number, default: 100, min: 0 },
    available: { type: Boolean, default: true },
});

const foodModel = mongoose.models.food || mongoose.model("fooditem", foodSchema);
//if "food" model is already there it will not recreates the food model again when file reruns.

export default foodModel;