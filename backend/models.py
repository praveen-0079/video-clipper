from sqlalchemy import Column, Integer, String, Float, DateTime, func
from database import Base

class Clip(Base):
    __tablename__ = "clips"

    id         = Column(Integer, primary_key=True, index=True)
    video_name = Column(String(255))
    clip_name  = Column(String(255))
    start_time = Column(Float)
    end_time   = Column(Float)
    duration   = Column(Float)
    file_path  = Column(String(500))
    created_at = Column(DateTime, default=func.now())