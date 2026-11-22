import foodModel from "../models/foodModel.js";
import fs from 'fs';
import path from "path";

//add food item 
const addFood = async (req, res) => {

    if (!req.file) {
        return res.status(400).json({success: false, message: "An image is required"});
    }
    const stock = req.body.stock === undefined ? 100 : Number(req.body.stock);
    if (!Number.isInteger(stock) || stock < 0) {
        await fs.promises.unlink(path.join("uploads", req.file.filename)).catch((error) => {
            console.error("Failed to remove invalid product image:", error);
        });
        return res.status(400).json({ success: false, message: "Stock must be a non-negative whole number." });
    }

    if (req.body.available !== undefined && ![true, false, "true", "false"].includes(req.body.available)) {
        await fs.promises.unlink(path.join("uploads", req.file.filename)).catch((error) => {
            console.error("Failed to remove invalid product image:", error);
        });
        return res.status(400).json({ success: false, message: "Availability must be true or false." });
    }
    const available = req.body.available === undefined
        ? true
        : req.body.available === true || req.body.available === "true";

    const fooditem = new foodModel({
        name: req.body.name,
        description: req.body.description,
        price: req.body.price,
        category: req.body.category,
        image: req.file.filename,
        stock,
        available
    })
    try {
        await fooditem.save();
        res.json({success: true, message: 'Food Added Successfully!'});
    } catch (error) {
        console.error(error);
        await fs.promises.unlink(path.join("uploads", req.file.filename)).catch((cleanupError) => {
            console.error("Failed to remove unsaved product image:", cleanupError);
        });
        res.status(error.name === "ValidationError" ? 400 : 500).json({success: false, message: 'Food Not Added!'});
    }
}

//All food list
const listFood = async (req,res) => {
try {
    // Pagination params
    const page = Math.max(1, parseInt(req.query.page)) || 1;
    // Enforce server-side maximum limit of 10 per page
    let requestedLimit = parseInt(req.query.limit);
    if (isNaN(requestedLimit) || requestedLimit < 1) requestedLimit = 10;
    const limit = Math.min(10, requestedLimit);
    const category = req.query.category;
    const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
    const showAll = req.query.all === 'true';

    const filter = {};
    if (category) filter.category = category;
    if (search) {
        const escapedSearch = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        filter.$or = [
            { name: { $regex: escapedSearch, $options: "i" } },
            { category: { $regex: escapedSearch, $options: "i" } },
        ];
    }

    // If client requests all items, return full list for the filter
    if (showAll) {
        const foodsAll = await foodModel.find(filter)
            .select('name price description image category stock available')
            .sort({ name: 1 })
            .lean();
        const totalAll = foodsAll.length;
        return res.json({
            success: true,
            message: "data is here",
            data: foodsAll,
            pagination: {
                total: totalAll,
                page: 1,
                limit: totalAll,
                totalPages: 1
            }
        });
    }

    const total = await foodModel.countDocuments(filter);
    const totalPages = Math.ceil(total / limit);
    const skip = (page - 1) * limit;

    const foods = await foodModel.find(filter)
        .select('name price description image category stock available')
        .sort({ name: 1 })
        .skip(skip)
        .limit(limit)
        .lean();

    res.json({
        success: true,
        message: "data is here",
        data: foods,
        pagination: {
            total,
            page,
            limit,
            totalPages
        }
    });
} catch (error) {
    console.log(error);
    res.json({success: false, message: 'Error while fetching foods'});
}
}

//Remove food item
const removeFood = async (req,res) => {
try {
    const food = await foodModel.findByIdAndDelete(req.body.id);
    if (!food) {
        return res.status(404).json({ success: false, message: "Food item not found." });
    }
    if (food.image) {
        await fs.promises.unlink(path.join("uploads", path.basename(food.image))).catch((error) => {
            if (error.code !== "ENOENT") {
                console.error("Failed to remove deleted product image:", error);
            }
        });
    }
    res.json({success: true, message: 'Food deleted successfully'});
} catch (error) {
    console.error(error)
    res.status(500).json({success: false, message: 'Food not deleted'});
}
}

const updateFood = async (req, res) => {
    try {
        const updates = {};
        ["name", "description", "price", "category", "stock", "available"].forEach(field => {
            if (req.body[field] !== undefined) updates[field] = req.body[field];
        });
        if (updates.stock !== undefined) {
            updates.stock = Number(updates.stock);
            if (!Number.isInteger(updates.stock) || updates.stock < 0) {
                if (req.file) {
                    await fs.promises.unlink(path.join("uploads", req.file.filename)).catch((error) => {
                        console.error("Failed to remove invalid product image:", error);
                    });
                }
                return res.status(400).json({ success: false, message: "Stock must be a non-negative whole number." });
            }
        }
        if (updates.available !== undefined) {
            if (![true, false, "true", "false"].includes(updates.available)) {
                if (req.file) {
                    await fs.promises.unlink(path.join("uploads", req.file.filename)).catch((error) => {
                        console.error("Failed to remove invalid product image:", error);
                    });
                }
                return res.status(400).json({ success: false, message: "Availability must be true or false." });
            }
            updates.available = updates.available === true || updates.available === "true";
        }
        if (req.file) updates.image = req.file.filename;

        const existingFood = await foodModel.findById(req.body.id).select("image");
        if (!existingFood) {
            if (req.file) {
                await fs.promises.unlink(path.join("uploads", req.file.filename)).catch((error) => {
                    console.error("Failed to remove unlinked product image:", error);
                });
            }
            return res.status(404).json({ success: false, message: "Food item not found." });
        }
        const food = await foodModel.findByIdAndUpdate(req.body.id, updates, { new: true, runValidators: true });
        if (!food) {
            if (req.file) {
                await fs.promises.unlink(path.join("uploads", req.file.filename)).catch((error) => {
                    console.error("Failed to remove unlinked product image:", error);
                });
            }
            return res.status(404).json({ success: false, message: "Food item not found." });
        }
        if (req.file && existingFood.image && existingFood.image !== req.file.filename) {
            await fs.promises.unlink(path.join("uploads", path.basename(existingFood.image))).catch((error) => {
                if (error.code !== "ENOENT") console.error("Failed to remove replaced product image:", error);
            });
        }
        res.json({ success: true, food });
    } catch (error) {
        console.error(error);
        if (req.file) {
            await fs.promises.unlink(path.join("uploads", req.file.filename)).catch((cleanupError) => {
                console.error("Failed to remove failed product image:", cleanupError);
            });
        }
        res.status(error.name === "ValidationError" ? 400 : 500).json({ success: false, message: "Unable to update food item." });
    }
};

export {addFood, listFood, removeFood, updateFood}