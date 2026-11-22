import mongoose from "mongoose";

const userSchema = mongoose.Schema({
    name: { type: String, required: true },
    email: { type: String, required: true, unique: true },
    password: { type: String, required: true },
    cartData: {type: Object, default:{}},
    address: { type: String },
    phone: { type: String },
    avatar: { type: String },
    role: { type: String, enum: ["customer", "admin"], default: "customer" }
}, {minimize: false});


const userModel = mongoose.models.user || new mongoose.model('user',userSchema);

export default userModel;