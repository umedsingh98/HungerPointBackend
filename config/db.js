import mongoose from "mongoose";

// Connect to MongoDB
export const connectDB = async () => {
  await mongoose.connect(process.env.MONGO_URI).then(() => console.log("MongoDB connected"))
}
