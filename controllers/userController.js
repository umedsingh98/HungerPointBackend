import userModel from "../models/userModel.js";
import jwt from 'jsonwebtoken';
import bcrypt from 'bcrypt';
import validator from 'validator';
import orderModel from "../models/orderModel.js";

const createToken = (id) => {
   return jwt.sign({id}, process.env.JWT_SECRET, { expiresIn: "7d" });
}

export const signup = async (req, res) => {

    const {name, password} = req.body;
    const email = typeof req.body.email === "string" ? req.body.email.trim().toLowerCase() : "";
    try {
        if (typeof name !== "string" || !name.trim() || typeof password !== "string") {
            return res.status(400).json({ success: false, message: "Name, email, and password are required." });
        }
        const exist = await userModel.findOne({email});
        if (exist) {
            return res.status(409).json({success: false, message: "User Already Exist."});
        }

        //Validating Email format & strong password
        if(!validator.isEmail(email)){
            return res.status(400).json({success: false, message: "Please enter a valid email."});
        }

        if(password.length < 8){
           return res.status(400).json({success: false, message: "Password must be at least 8 characters."});
        }

        //Hashing the password
        const salt = await bcrypt.genSalt(10);
        const hashedPassword = await bcrypt.hash(password, salt);

        const newUser = new userModel({
            name: name,
            email: email,
            password: hashedPassword
        });
       const user = await newUser.save();
       
        const token = createToken(user._id);
        res.json({ success: true,message: "Registered Successfully!", token});

    } catch (error) {
        console.error(error);
        res.status(500).json({success: false, message: "Error saving user."});
    }
}

export const login = async (req, res) => {
    const {password} = req.body;
    const email = typeof req.body.email === "string" ? req.body.email.trim().toLowerCase() : "";
    try {
        if (!email || typeof password !== "string" || !password) {
            return res.status(400).json({ success: false, message: "Email and password are required." });
        }
        const user = await userModel.findOne({email});
        if (!user) {
            return res.status(401).json({success: false, message: "Invalid email or password."});
        }
        const isMatch = await bcrypt.compare(password, user.password);

        if (!isMatch) {
            return res.status(401).json({success: false, message: "Invalid email or password."});
        }

        // Generate token and return success
        const token = createToken(user._id);
        res.json({ success: true, message: "Login successful!", token, role: user.role || "customer"});
    }
    catch (error) {
        console.error(error);
        res.status(500).json({success: false, message: "Error while logging in..."});
    }
}

export const getProfile = async (req, res) => {
    try {
        const user = await userModel.findById(req.body.userId).select('-password');
        if (!user) {
            return res.json({ success: false, message: "User not found." });
        }
        res.json({ success: true, user });
    } catch (error) {
        res.json({ success: false, message: error.message });
    }
};

export const updateProfile = async (req, res) => {
    try {
        const { name, address, phone, avatar } = req.body;
        const user = await userModel.findByIdAndUpdate(
            req.body.userId,
            { name, address, phone, avatar },
            { new: true, runValidators: true }
        ).select('-password');
        if (!user) {
            return res.json({ success: false, message: "User not found." });
        }
        res.json({ success: true, message: "Profile updated successfully.", user });
    } catch (error) {
        res.json({ success: false, message: error.message });
    }
};

export const getOrderHistory = async (req, res) => {
    try {
        const orders = await orderModel.find({ userId: req.body.userId }).sort({ date: -1 });
        res.json({ success: true, orders });
    } catch (error) {
        res.json({ success: false, message: error.message });
    }
};