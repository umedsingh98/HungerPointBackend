import mongoose from "mongoose";
import foodModel from "../models/foodModel.js";

// Connect to MongoDB
export const connectDB = async () => {
  await mongoose.connect(process.env.MONGO_URI);
  await Promise.all([
    foodModel.updateMany({ stock: { $exists: false } }, { $set: { stock: 100 } }),
    foodModel.updateMany({ available: { $exists: false } }, { $set: { available: true } })
  ]);
  console.log("MongoDB connected");
}
