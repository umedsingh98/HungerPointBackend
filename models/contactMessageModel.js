import mongoose from "mongoose";

const contactMessageSchema = new mongoose.Schema({
    name: { type: String, required: true, trim: true, maxlength: 100 },
    email: { type: String, required: true, trim: true, lowercase: true, maxlength: 254 },
    phone: { type: String, trim: true, maxlength: 30, default: "" },
    subject: {
        type: String,
        required: true,
        enum: [
            "General enquiry",
            "Order support",
            "Refund or cancellation",
            "Restaurant partnership",
            "Feedback"
        ]
    },
    message: { type: String, required: true, trim: true, minlength: 10, maxlength: 5000 },
}, { timestamps: true });

const contactMessageModel = mongoose.models.contactMessage
    || mongoose.model("contactMessage", contactMessageSchema);

export default contactMessageModel;
