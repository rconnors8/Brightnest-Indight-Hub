# IMPORTANT:
# Before running this code, make sure these libraries are pip installed:
# pip install pandas numpy transformers torch sentence-transformers

import os
import pandas as pd
from transformers import pipeline
from sentence_transformers import SentenceTransformer, util 

# ============================================================
# USER SETTINGS
# ============================================================

CUSTOMERS_FILE = "customers.csv"
SUPPORT_FILE = "support_tickets.csv"
SURVEY_FILE = "survey_responses.csv"
REVIEWS_FILE = "product_reviews.csv"

SAVE_TEXT_SUMMARY = True
TEXT_SUMMARY_FILE = "brightnest_summary.txt"
TOP_N_EXAMPLES = 3
MAX_TEXT_CHARS = 500

THEME_DEFINITIONS = {
    "Shipping Delay": "The customer says the order arrived late, shipping was delayed, or delivery took too long.",
    "Damaged on Arrival": "The customer says the item arrived broken, scratched, cracked, or damaged.",
    "Product Quality": "The customer says the product feels cheap, low quality, or not durable.",
    "Wrong Item Received": "The customer says they received the wrong product or wrong version.",
    "Missing Parts": "The customer says the order or item was incomplete or missing components.",
    "Packaging Waste": "The customer complains about too much packaging, plastic, or waste.",
    "Website Usability": "The customer had trouble using the website, product page, or checkout.",
    "Customer Support Response": "The customer says support was slow, unhelpful, or took too long to respond.",
    "Sizing/Dimensions Mismatch": "The customer says the size or dimensions were unclear or different than expected.",
    "Price Concern": "The customer says the item is too expensive, overpriced, or not worth the price.",
    "Loved Design": "The customer praises the design, style, or appearance of the product.",
    "Loved Sustainability": "The customer praises the eco-friendly or sustainable aspects of the brand or product."
}

# ============================================================
# VALIDATION HELPERS
# ============================================================

def ensure_file_exists(file_path):
    if not os.path.exists(file_path):
        raise FileNotFoundError(f"Missing file: {file_path}")

def load_csv_safe(file_path, required_columns):
    ensure_file_exists(file_path)

    try:
        df = pd.read_csv(file_path)
    except Exception as e:
        raise RuntimeError(f"Could not read {file_path}: {e}")

    missing_cols = [col for col in required_columns if col not in df.columns]
    if missing_cols:
        raise ValueError(
            f"{file_path} is missing required columns: {missing_cols}"
        )

    return df

# ============================================================
# LOAD SOURCE FILES
# ============================================================

try:
    customers_df = load_csv_safe(
        CUSTOMERS_FILE,
        ["CustomerID"]
    )

    support_df = load_csv_safe(
        SUPPORT_FILE,
        ["CustomerID", "Date", "Channel", "ProductLine", "CommentText"]
    )

    survey_df = load_csv_safe(
        SURVEY_FILE,
        ["CustomerID", "Date", "Channel", "ProductLine", "CommentText"]
    )

    reviews_df = load_csv_safe(
        REVIEWS_FILE,
        ["CustomerID", "Date", "Channel", "ProductLine", "CommentText"]
    )

except Exception as e:
    print(f"\nERROR: {e}")
    print("Please fix the input files and run the script again.")
    raise SystemExit(1)

# ============================================================
# STANDARDIZE AND COMBINE FEEDBACK INTERNALLY
# ============================================================

support_std = support_df[["CustomerID", "Date", "Channel", "ProductLine", "CommentText"]].copy()
support_std["Source"] = "Support Ticket"

survey_std = survey_df[["CustomerID", "Date", "Channel", "ProductLine", "CommentText"]].copy()
survey_std["Source"] = "Survey Response"

reviews_std = reviews_df[["CustomerID", "Date", "Channel", "ProductLine", "CommentText"]].copy()
reviews_std["Source"] = "Product Review"

feedback_df = pd.concat([support_std, survey_std, reviews_std], ignore_index=True)

feedback_df["CommentText"] = feedback_df["CommentText"].fillna("").astype(str).str.strip()
feedback_df["Date"] = pd.to_datetime(feedback_df["Date"], errors="coerce")

feedback_df = feedback_df[feedback_df["CommentText"] != ""].copy()
feedback_df = feedback_df[feedback_df["Date"].notna()].copy()

if feedback_df.empty:
    print("ERROR: No usable customer feedback rows were found after cleaning.")
    raise SystemExit(1)

feedback_df["Month"] = feedback_df["Date"].dt.to_period("M").astype(str)

# ============================================================
# LOAD AI MODELS
# ============================================================

print("Loading AI models...")

sentiment_model = pipeline("sentiment-analysis")
embedding_model = SentenceTransformer("sentence-transformers/all-mpnet-base-v2")

theme_names = list(THEME_DEFINITIONS.keys())
theme_texts = list(THEME_DEFINITIONS.values())
theme_embeddings = embedding_model.encode(theme_texts, convert_to_tensor=True)

# ============================================================
# AI FUNCTIONS
# ============================================================

def predict_sentiment_ai(text):
    text = text[:MAX_TEXT_CHARS]
    result = sentiment_model(text)[0]
    label = result["label"].upper()

    if "POS" in label:
        return "Positive"
    elif "NEG" in label:
        return "Negative"
    return label.title()

def predict_theme_ai(text):
    text = text[:MAX_TEXT_CHARS]
    text_embedding = embedding_model.encode(text, convert_to_tensor=True)
    similarities = util.cos_sim(text_embedding, theme_embeddings)[0]
    best_idx = int(similarities.argmax())
    return theme_names[best_idx]

# ============================================================
# RUN AI
# ============================================================

print("Analyzing customer feedback with AI...")

feedback_df["PredictedSentiment"] = feedback_df["CommentText"].apply(predict_sentiment_ai)
feedback_df["PredictedTheme"] = feedback_df["CommentText"].apply(predict_theme_ai)

# ============================================================
# SUMMARIES
# ============================================================

sentiment_counts = feedback_df["PredictedSentiment"].value_counts()

top_themes = (
    feedback_df["PredictedTheme"]
    .value_counts()
    .reset_index()
)
top_themes.columns = ["Theme", "Count"]

negative_df = feedback_df[feedback_df["PredictedSentiment"] == "Negative"].copy()

top_negative_themes = (
    negative_df["PredictedTheme"]
    .value_counts()
    .reset_index()
)
top_negative_themes.columns = ["Theme", "Count"]

monthly_negative = (
    negative_df.groupby(["Month", "PredictedTheme"])
    .size()
    .reset_index(name="Count")
    .sort_values(["Month", "Count"], ascending=[True, False])
)

channel_negative = (
    negative_df.groupby(["Channel", "PredictedTheme"])
    .size()
    .reset_index(name="Count")
    .sort_values(["Channel", "Count"], ascending=[True, False])
)

# ============================================================
# BUILD TEXT SUMMARY
# ============================================================

lines = []

lines.append("BRIGHTNEST HOME - AI CUSTOMER INSIGHT SUMMARY")
lines.append("=" * 55)
lines.append("")
lines.append(f"Total customer records: {len(customers_df)}")
lines.append(f"Total feedback records analyzed: {len(feedback_df)}")
lines.append("")

lines.append("SENTIMENT BREAKDOWN")
lines.append("-" * 20)
for label, count in sentiment_counts.items():
    lines.append(f"{label}: {count}")
lines.append("")

lines.append("TOP THEMES OVERALL")
lines.append("-" * 20)
for _, row in top_themes.head(5).iterrows():
    lines.append(f"{row['Theme']}: {row['Count']}")
lines.append("")

lines.append("TOP NEGATIVE COMPLAINTS")
lines.append("-" * 24)
for _, row in top_negative_themes.head(5).iterrows():
    lines.append(f"{row['Theme']}: {row['Count']}")
lines.append("")

lines.append("MONTHLY NEGATIVE TRENDS (TOP 10 ROWS)")
lines.append("-" * 36)
for _, row in monthly_negative.head(10).iterrows():
    lines.append(f"{row['Month']} | {row['PredictedTheme']} | {row['Count']}")
lines.append("")

lines.append("NEGATIVE THEMES BY CHANNEL (TOP 10 ROWS)")
lines.append("-" * 38)
for _, row in channel_negative.head(10).iterrows():
    lines.append(f"{row['Channel']} | {row['PredictedTheme']} | {row['Count']}")
lines.append("")

lines.append("REPRESENTATIVE CUSTOMER COMMENTS")
lines.append("-" * 32)

for theme in top_negative_themes["Theme"].head(3).tolist():
    lines.append(f"\n{theme}:")
    examples = negative_df.loc[
        negative_df["PredictedTheme"] == theme, "CommentText"
    ].head(TOP_N_EXAMPLES)

    for i, comment in enumerate(examples, start=1):
        lines.append(f"  {i}. {comment}")

summary_text = "\n".join(lines)

# ============================================================
# OUTPUT
# ============================================================

print("\n" + summary_text)

if SAVE_TEXT_SUMMARY:
    with open(TEXT_SUMMARY_FILE, "w", encoding="utf-8") as f:
        f.write(summary_text)
    print(f"\nSaved text summary: {TEXT_SUMMARY_FILE}")