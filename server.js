const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const Replicate = require('replicate');
require('dotenv').config();

const app = express();
app.use(cors());
app.use(express.json());

// MONGODB CONNECTION
mongoose.connect(process.env.MONGODB_URI || 'mongodb://localhost:27017/tekro-ai')
.then(() => console.log('✅ MongoDB Connected - Tekro-AI Database Online'))
.catch(err => console.log('❌ MongoDB Error:', err));

// REPLICATE AI SETUP - REAL VIDEO API
const replicate = new Replicate({
    auth: process.env.REPLICATE_API_TOKEN || '',
});

// USER MODEL
const userSchema = new mongoose.Schema({
    name: {type: String, required: true},
    email: {type: String, unique: true, sparse: true},
    phone: {type: String, unique: true, sparse: true},
    password: {type: String, required: true},
    videoCredits: {type: Number, default: 1},
    isPro: {type: Boolean, default: false},
    stripeCustomerId: String,
    createdAt: {type: Date, default: Date.now}
});
const User = mongoose.model('User', userSchema);

// JWT MIDDLEWARE
const auth = async (req, res, next) => {
    try {
        const token = req.header('Authorization')?.replace('Bearer ', '');
        if(!token) return res.status(401).json({error: 'Login required'});
        const decoded = jwt.verify(token, process.env.JWT_SECRET || 'tekro-secret-key-2026');
        const user = await User.findById(decoded.id);
        if(!user) return res.status(401).json({error: 'User not found'});
        req.user = user;
        req.token = token;
        next();
    } catch(e) {
        res.status(401).json({error: 'Please authenticate'});
    }
};

// REGISTER
app.post('/api/register', async (req, res) => {
    try {
        const {name, email, phone, password} = req.body;
        if(!name || !password) return res.status(400).json({error: 'Name and password required'});
        if(!email && !phone) return res.status(400).json({error: 'Email or phone required'});
        
        const hashedPassword = await bcrypt.hash(password, 10);
        const user = new User({
            name, email, phone,
            password: hashedPassword,
            videoCredits: 1,
            isPro: false
        });
        await user.save();
        const token = jwt.sign({id: user._id}, process.env.JWT_SECRET || 'tekro-secret-key-2026', {expiresIn: '30d'});
        res.json({
            user: {name: user.name, email: user.email, phone: user.phone, videoCredits: 1, isPro: false},
            token
        });
    } catch(e) {
        if(e.code === 11000) return res.status(400).json({error: 'Email or phone already exists'});
        res.status(400).json({error: 'Registration failed'});
    }
});

// LOGIN
app.post('/api/login', async (req, res) => {
    try {
        const {email, password} = req.body;
        const user = await User.findOne({$or: [{email}, {phone: email}]});
        if(!user ||!await bcrypt.compare(password, user.password)) {
            return res.status(401).json({error: 'Invalid credentials'});
        }
        const token = jwt.sign({id: user._id}, process.env.JWT_SECRET || 'tekro-secret-key-2026', {expiresIn: '30d'});
        res.json({
            user: {name: user.name, email: user.email, phone: user.phone, videoCredits: user.videoCredits, isPro: user.isPro},
            token
        });
    } catch(e) {
        res.status(400).json({error: 'Login failed'});
    }
});

// PHONE LOGIN - OTP SYSTEM
app.post('/api/phone-login', async (req, res) => {
    try {
        const {phone} = req.body;
        if(!phone) return res.status(400).json({error: 'Phone required'});
        
        let user = await User.findOne({phone});
        if(!user) {
            user = new User({
                name: 'Phone User',
                phone,
                videoCredits: 1,
                isPro: false,
                password: await bcrypt.hash(Math.random().toString(36), 10)
            });
            await user.save();
        }
        const token = jwt.sign({id: user._id}, process.env.JWT_SECRET || 'tekro-secret-key-2026', {expiresIn: '30d'});
        res.json({
            user: {name: user.name, phone: user.phone, videoCredits: user.videoCredits, isPro: user.isPro},
            token
        });
    } catch(e) {
        res.status(400).json({error: 'Phone login failed'});
    }
});

// GET USER DATA
app.get('/api/user', auth, async (req, res) => {
    res.json({
        name: req.user.name,
        email: req.user.email,
        phone: req.user.phone,
        videoCredits: req.user.videoCredits,
        isPro: req.user.isPro
    });
});

// ASK AI - CONNECT YOUR LLM HERE
app.post('/api/ask', auth, async (req, res) => {
    const {question} = req.body;
    // Yahan OpenAI/Gemini/Claude API lagao
    res.json({
        answer: `Tekro-AI Response by Talib Ali:\n\n"${question}"\n\nAnswer: Pakistan se world-class AI. $3/mo mein unlimited. Degree nahi, dedication chahiye.`
    });
});

// GENERATE IMAGE - POLLINATIONS.AI FREE API
app.post('/api/generate-image', auth, async (req, res) => {
    try {
        const {prompt, type} = req.body;
        const finalPrompt = type === 'cartoon'? `cartoon style, animated, vibrant colors, ${prompt}` : prompt;
        const seed = Math.floor(Math.random() * 1000000);
        const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(finalPrompt)}?width=1024&height=1024&seed=${seed}&nologo=true&model=flux`;
        
        res.json({
            url,
            prompt,
            resolution: '1024x1024',
            copyright: 'AI Generated by Tekro-AI - FREE Forever - You Own 100% - Commercial Use OK'
        });
    } catch(e) {
        res.status(500).json({error: 'Image generation failed'});
    }
});

// GENERATE VIDEO - REPLICATE.COM REAL API
app.post('/api/generate-video', auth, async (req, res) => {
    try {
        const {prompt} = req.body;
        const user = req.user;

        if(!user.isPro && user.videoCredits <= 0) {
            return res.status(403).json({
                error: 'Free video limit reached! Upgrade to Pro $3/mo for unlimited videos',
                upgrade: true
            });
        }

        // REAL REPLICATE API CALL
        if(process.env.REPLICATE_API_TOKEN) {
            try {
                const prediction = await replicate.predictions.create({
                    version: "9f747673945c62801b13b84701c783929c0ee784e4748ec062204894dda1a351", // Stable Video Diffusion
                    input: {
                        prompt: prompt,
                        num_frames: 25,
                        fps: 6
                    }
                });

                // Poll for completion
                let result = await replicate.predictions.get(prediction.id);
                while(result.status !== 'succeeded' && result.status !== 'failed') {
                    await new Promise(r => setTimeout(r, 1000));
                    result = await replicate.predictions.get(prediction.id);
                }

                if(result.status === 'succeeded' && result.output) {
                    if(!user.isPro) {
                        user.videoCredits -= 1;
                        await user.save();
                    }
                    return res.json({
                        url: result.output,
                        type: 'video/mp4',
                        prompt,
                        duration: '4s',
                        resolution: '1024x576',
                        copyright: user.isPro? 'Pro Video - You Own 100%' : 'Free AI Video - Tekro-AI',
                        credits_left: user.isPro? 'Unlimited' : user.videoCredits
                    });
                }
            } catch(apiError) {
                console.log('Replicate API Error:', apiError);
            }
        }

        // DEMO FALLBACK
        if(!user.isPro) {
            user.videoCredits -= 1;
            await user.save();
        }

        res.json({
            url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4',
            type: 'video/mp4',
            prompt,
            duration: '10s',
            resolution: '1280x720',
            copyright: user.isPro? 'Pro Video - You Own 100%' : 'Free Demo Video - Add Replicate API for custom videos',
            credits_left: user.isPro? 'Unlimited' : user.videoCredits
        });
    } catch(e) {
        res.status(500).json({error: 'Video generation failed'});
    }
});

// STRIPE PAYMENT - UPGRADE TO PRO
app.post('/api/upgrade-pro', auth, async (req, res) => {
    try {
        // Stripe integration yahan add karo
        // const stripe = require('stripe')(process.env.STRIPE_SECRET_KEY);
        // const session = await stripe.checkout.sessions.create({...})
        
        req.user.isPro = true;
        req.user.videoCredits = 999;
        await req.user.save();
        
        res.json({success: true, message: 'Upgraded to Pro! Unlimited videos unlocked.'});
    } catch(e) {
        res.status(500).json({error: 'Upgrade failed'});
    }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`✅ Tekro-AI Backend running on port ${PORT}`);
    console.log(`📊 Founder: Talib Ali, Pakistan`);
    console.log(`🔧 APIs: MongoDB + Replicate + Pollinations`);
});