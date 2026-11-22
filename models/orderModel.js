import mongoose from "mongoose";

const orderSchema = new mongoose.Schema({
    userId: {type: String, required: true},
    items: {type: Array, required: true},
    amount: {type: Number, required: true},
    address: {type: Object, required: true},
    status: {
        type: String,
        enum: ["Payment Pending", "Food Processing", "Confirmed", "Preparing", "Out for Delivery", "Delivered", "Cancellation Pending", "Cancelled"],
        default: 'Food Processing'
    },
    date: {type: Date, default: Date.now},
    paymentMethod: {type: String, enum: ["card", "cod"], default: "cod"},
    paymentStatus: {type: String, enum: ["unpaid", "pending", "paid", "failed", "refunded", "simulated"], default: "unpaid"},
    stripeSessionId: {type: String},
    paymentIntentId: {type: String},
    payment: {type: Boolean, default: false},
});

const orderModel = mongoose.models.order || mongoose.model("order", orderSchema);

export default orderModel;