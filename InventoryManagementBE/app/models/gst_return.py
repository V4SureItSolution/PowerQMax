from app import db
from datetime import datetime


class GSTSetting(db.Model):
    """Stores GST rate (changeable from settings)."""
    __tablename__ = 'gst_settings'

    id         = db.Column(db.Integer, primary_key=True)
    gst_rate   = db.Column(db.Float, default=9.0)   # e.g. 9.0
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    def to_dict(self):
        return {'id': self.id, 'gstRate': self.gst_rate}


def ensure_gst_setting_schema(engine=None):
    try:
        from sqlalchemy import inspect
        target_engine = engine or db.engine
        inspector = inspect(target_engine)
        if 'gst_settings' not in inspector.get_table_names():
            GSTSetting.__table__.create(target_engine, checkfirst=True)
            # Seed default row
            from app import db as _db
            with target_engine.connect() as conn:
                conn.execute(
                    GSTSetting.__table__.insert(),
                    [{'gst_rate': 9.0}]
                )
                conn.commit()
            print("Created gst_settings table with default 9%")
    except Exception as e:
        print(f"Error in ensure_gst_setting_schema: {e}")
