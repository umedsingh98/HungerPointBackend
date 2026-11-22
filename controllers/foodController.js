import foodModel from "../models/foodModel.js";
import fs from 'fs';

//add food item 
const addFood = async (req, res) => {

    if (!req.file) {
        return res.status(400).json({success: false, message: "An image is required"});
    }
    let image_filename = `${req.file.filename}`;

    const fooditem = new foodModel({
        name: req.body.name,
        description: req.body.description,
        price: req.body.price,
        category: req.body.category,
        image: image_filename
    })
    try {
        await fooditem.save();
        res.json({success: true, message: 'Food Added Successfully!'});
    } catch (error) {
        console.log(error);
        res.status(500).json({success: false, message: 'Food Not Added!'});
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
    const showAll = req.query.all === 'true';

    const filter = {};
    if (category) filter.category = category;

    // If client requests all items, return full list for the filter
    if (showAll) {
        const foodsAll = await foodModel.find(filter)
            .select('name price description image category')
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
        .select('name price description image category')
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
    console.log(req);
try {
    const food = await foodModel.findById(req.body.id);
    fs.unlink(`uploads/${food.image}`, () => {})

    await foodModel.findByIdAndDelete(req.body.id);
    res.json({success: true, message: 'Food deleted successfully'});
} catch (error) {
    console.log(error)
    res.json({success: false, message: 'Food not deleted'});
}
}

const updateFood = async (req, res) => {
    try {
        const updates = {};
        ["name", "description", "price", "category", "stock", "available"].forEach(field => {
            if (req.body[field] !== undefined) updates[field] = req.body[field];
        });
        const food = await foodModel.findByIdAndUpdate(req.body.id, updates, { new: true, runValidators: true });
        if (!food) return res.status(404).json({ success: false, message: "Food item not found." });
        res.json({ success: true, food });
    } catch (error) {
        console.error(error);
        res.status(500).json({ success: false, message: "Unable to update food item." });
    }
};

export {addFood, listFood, removeFood, updateFood}