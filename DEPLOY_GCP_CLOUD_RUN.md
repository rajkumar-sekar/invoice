# Deploy Invoice App to Google Cloud Run (PowerShell)

## 1) Set Variables
```powershell
$PROJECT_ID="project-71e06ff4-4509-4b79-a82"
$REGION="asia-south1"
$REPO="gcp-raj-repo"
$MONGO_URL="mongodb+srv://rajkumarraj6_db_user:9SwZYywIIBKhwtSL@cluster-arun-agencies-1.lnn2szb.mongodb.net/"
```

## 2) Authenticate and Configure Artifact Registry
```powershell
gcloud config set project $PROJECT_ID
gcloud auth login
gcloud auth configure-docker asia-south1-docker.pkg.dev
```

## 3) Ensure Artifact Registry Repository Exists
```powershell
gcloud artifacts repositories create $REPO `
  --repository-format=docker `
  --location=$REGION `
  --description="Invoice app Docker images"
```

If the repo already exists, you can ignore the "already exists" error.

## 4) Build and Push Backend Image
```powershell
Set-Location c:\Learning\GitHub\invoice\backend

docker build -t asia-south1-docker.pkg.dev/$PROJECT_ID/$REPO/invoice-backend:latest .
docker push asia-south1-docker.pkg.dev/$PROJECT_ID/$REPO/invoice-backend:latest
```

## 5) Deploy Backend to Cloud Run
```powershell
gcloud run deploy invoice-backend `
  --image asia-south1-docker.pkg.dev/$PROJECT_ID/$REPO/invoice-backend:latest `
  --region $REGION `
  --allow-unauthenticated `
  --set-env-vars "MONGO_URL=$MONGO_URL,DB_NAME=invoicedb,CORS_ORIGINS=*"
```

Save backend URL from output (example: `https://invoice-backend-xxxxx-uc.a.run.app`).

## 6) Build and Push Frontend Image (with backend URL)
```powershell
Set-Location c:\Learning\GitHub\invoice\frontend
$BACKEND_URL="https://invoice-backend-xxxxx-uc.a.run.app"

docker build --build-arg REACT_APP_BACKEND_URL=$BACKEND_URL `
  -t asia-south1-docker.pkg.dev/$PROJECT_ID/$REPO/invoice-frontend:latest .
docker push asia-south1-docker.pkg.dev/$PROJECT_ID/$REPO/invoice-frontend:latest
```

## 7) Deploy Frontend to Cloud Run
```powershell
gcloud run deploy invoice-frontend `
  --image asia-south1-docker.pkg.dev/$PROJECT_ID/$REPO/invoice-frontend:latest `
  --region $REGION `
  --allow-unauthenticated
```

Save frontend URL from output (example: `https://invoice-frontend-xxxxx-uc.a.run.app`).

## 8) Tighten Backend CORS to Frontend URL (Recommended)
```powershell
$FRONTEND_URL="https://invoice-frontend-xxxxx-uc.a.run.app"

gcloud run services update invoice-backend `
  --region $REGION `
  --set-env-vars "MONGO_URL=$MONGO_URL,DB_NAME=invoicedb,CORS_ORIGINS=$FRONTEND_URL"
```

## 9) Optional: Read Backend Logs
```powershell
gcloud run services logs read invoice-backend --region $REGION --limit 200
```

---

## MongoDB Atlas IP Allowlist Note
Cloud Run does not provide a fixed outbound IP by default.

- Quick test: allow `0.0.0.0/0` in Atlas temporarily.
- Production: configure Serverless VPC Access + Cloud NAT with a static IP and whitelist that IP in Atlas.
