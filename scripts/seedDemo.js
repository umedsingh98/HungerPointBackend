import "dotenv/config";
import bcrypt from "bcrypt";
import { connectDB } from "../config/db.js";
import userModel from "../models/userModel.js";

const seedDemoAccounts = async () => {
  await connectDB();

  const accounts = [
    {
      name: "HungerPoint Demo Customer",
      email: "customer@hungerpoint.demo",
      password: "Demo@123",
      role: "customer",
    },
    {
      name: "HungerPoint Admin",
      email: "admin@hungerpoint.demo",
      password: "Admin@123",
      role: "admin",
    },
  ];

  for (const account of accounts) {
    const existing = await userModel.findOne({ email: account.email });
    const password = await bcrypt.hash(account.password, 10);
    if (existing) {
      await userModel.findByIdAndUpdate(existing._id, {
        name: account.name,
        password,
        role: account.role,
      });
    } else {
      await userModel.create({
        name: account.name,
        email: account.email,
        password,
        role: account.role,
        cartData: {},
      });
    }
  }

  console.log("Demo accounts ready");
  console.log("Customer: customer@hungerpoint.demo / Demo@123");
  console.log("Admin: admin@hungerpoint.demo / Admin@123");
  process.exit(0);
};

seedDemoAccounts().catch((error) => {
  console.error(error);
  process.exit(1);
});
